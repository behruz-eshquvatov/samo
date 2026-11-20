import json
from datetime import datetime
from hashlib import sha256
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Header, Query, Request, Response
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import DateTime, String, UniqueConstraint, and_, func, or_, select
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.admin import AuthenticatedAdmin
from samo.core.db import Base, Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guides.admin_router import PlaceCreate, add_place
from samo.modules.guides.media import UPLOAD_BODY, log_upload, read_upload
from samo.modules.places.models import Place
from samo.modules.places.repository import geography_point
from samo.modules.platform.catalog import DESTINATIONS_BY_ID

router = APIRouter(prefix="/admin/place-imports", tags=["place imports"])


class PlaceImport(Base):
    __tablename__ = "place_imports"
    __table_args__ = (
        UniqueConstraint("staff_id", "request_key", name="uq_place_import_staff_key"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    staff_id: Mapped[str] = mapped_column(String(100))
    request_key: Mapped[str] = mapped_column(String(120))
    digest: Mapped[str] = mapped_column(String(64))
    license: Mapped[str] = mapped_column(String(240))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    status: Mapped[str] = mapped_column(String(12), index=True)
    entries: Mapped[list] = mapped_column(JSONB)
    report: Mapped[list] = mapped_column(JSONB)


class ImportRow(BaseModel):
    row: int
    status: Literal["imported", "duplicate", "invalid"]
    place_id: UUID | None = None
    errors: list[str] = Field(default_factory=list)


class ImportProgress(BaseModel):
    job_id: UUID
    status: Literal["queued", "completed"]
    license: str
    rows: list[ImportRow]


def progress(job: PlaceImport) -> ImportProgress:
    return ImportProgress(job_id=job.id, status=job.status, license=job.license, rows=job.report)


@router.post(
    "",
    status_code=202,
    openapi_extra=UPLOAD_BODY,
    responses=problem_responses(401, 403, 408, 409, 413, 415),
)
async def enqueue_import(
    request: Request,
    response: Response,
    db: Database,
    admin: AuthenticatedAdmin,
    license: Annotated[str, Query(min_length=1, max_length=240, pattern=r"\S")],
    key: Annotated[str, Header(alias="Idempotency-Key", min_length=1, max_length=120)],
) -> ImportProgress:
    content = await read_upload(request, max_bytes=1024 * 1024)
    try:
        rows = json.loads(content.decode("utf-8-sig"), parse_constant=reject_nonfinite)
        if not isinstance(rows, list) or not 1 <= len(rows) <= 100:
            raise ValueError
        # Reject data PostgreSQL JSONB cannot represent before opening a job.
        normalized = json.dumps(rows, ensure_ascii=False, allow_nan=False)
        if "\\u0000" in normalized or "\x00" in normalized:
            raise ValueError
        normalized.encode("utf-8")
    except (ValueError, RecursionError):
        raise ApiError(
            422, "invalid_place_import", "Upload a UTF-8 JSON array of 1–100 rows."
        ) from None
    license = license.strip()
    digest = sha256(license.encode() + b"\x00" + content).hexdigest()
    job = await db.scalar(
        insert(PlaceImport)
        .values(
            staff_id=admin,
            request_key=key,
            digest=digest,
            license=license,
            status="queued",
            entries=rows,
            report=[],
        )
        .on_conflict_do_nothing(constraint="uq_place_import_staff_key")
        .returning(PlaceImport)
    )
    if job is None:
        job = await db.scalar(
            select(PlaceImport).where(PlaceImport.staff_id == admin, PlaceImport.request_key == key)
        )
        if job is None or job.digest != digest:
            raise ApiError(409, "idempotency_conflict", "Use a new key for a changed import.")
    else:
        log_upload(db, admin, job.id, "place_import.queue", target_type="place_import")
    result = progress(job)
    response.headers["Location"] = f"/api/v1/admin/place-imports/{job.id}"
    await db.commit()
    return result


def reject_nonfinite(value: str) -> None:
    raise ValueError("Non-finite JSON number")


@router.get("/{job_id}", responses=problem_responses(401, 403, 404))
async def get_import(job_id: UUID, db: Database, admin: AuthenticatedAdmin) -> ImportProgress:
    job = await db.scalar(
        select(PlaceImport).where(PlaceImport.id == job_id, PlaceImport.staff_id == admin)
    )
    if job is None:
        raise ApiError(404, "place_import_not_found", "Place import was not found.")
    return progress(job)


async def possible_duplicate(db: AsyncSession, item: PlaceCreate) -> UUID | None:
    point = geography_point(item.coordinates.lat, item.coordinates.lon)
    names = item.names.model_dump() if isinstance(item.names, BaseModel) else item.names
    name_matches = [
        func.lower(func.trim(Place.names[lang].astext)) == name.strip().lower()
        for lang, name in names.items()
    ]
    return await db.scalar(
        select(Place.id)
        .where(
            Place.destination_id == item.destination_id,
            or_(
                *name_matches,
                and_(Place.category == item.category, func.ST_DWithin(Place.location, point, 10)),
            ),
        )
        .order_by(Place.published.desc(), Place.id)
        .limit(1)
    )


async def import_row(db: AsyncSession, staff_id: str, number: int, raw) -> ImportRow:
    try:
        item = PlaceCreate.model_validate(raw)
    except ValidationError as error:
        errors = [
            ".".join(str(part) for part in detail["loc"]) + ": " + detail["type"]
            for detail in error.errors()[:20]
        ]
        return ImportRow(row=number, status="invalid", errors=errors)
    if item.destination_id not in DESTINATIONS_BY_ID:
        return ImportRow(row=number, status="invalid", errors=["Unknown destination_id."])
    duplicate = await possible_duplicate(db, item)
    if duplicate is not None:
        return ImportRow(row=number, status="duplicate", place_id=duplicate)
    place_id = add_place(db, item, staff_id, published=False)
    await db.flush()
    return ImportRow(row=number, status="imported", place_id=place_id)


async def process_next_import(sessions: async_sessionmaker[AsyncSession]) -> bool:
    async with sessions.begin() as db:
        # Serialize imports so jobs see drafts committed by earlier jobs.
        if not await db.scalar(select(func.pg_try_advisory_xact_lock(10419017))):
            return False
        job = await db.scalar(
            select(PlaceImport)
            .where(PlaceImport.status == "queued")
            .order_by(PlaceImport.created_at, PlaceImport.id)
            .limit(1)
            .with_for_update()
        )
        if job is None:
            return False
        reports = [
            await import_row(db, job.staff_id, index, raw)
            for index, raw in enumerate(job.entries, 1)
        ]
        job.report = [row.model_dump(mode="json") for row in reports]
        job.entries = []
        job.status = "completed"
        log_upload(db, job.staff_id, job.id, "place_import.complete", target_type="place_import")
    return True
