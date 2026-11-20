from datetime import date
from typing import Annotated, Literal, TypeVar
from uuid import UUID, uuid4

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, StringConstraints
from sqlalchemy import Boolean, String, func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.admin import AuthenticatedAdmin
from samo.core.db import Base, Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.router import ReadOnlyGuest
from samo.modules.guests.schemas import Money
from samo.modules.guides.media import log_upload
from samo.modules.guides.schemas import LocalizedStory, LocalizedTitle, VerifiedSource
from samo.modules.platform.catalog import DESTINATIONS_BY_ID
from samo.modules.platform.schemas import LanguageCode
from samo.modules.transport.routing_schemas import GeoPoint

router = APIRouter(tags=["editorial catalog"])
AdminErrors = problem_responses(401, 403, 404)
StationKind = Literal["train", "bus", "airport"]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
PageLimit = Annotated[int, Query(ge=1, le=100)]


class EditorialRecord:
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    destination_id: Mapped[UUID] = mapped_column(index=True)
    published: Mapped[bool] = mapped_column(Boolean)
    details: Mapped[dict] = mapped_column(JSONB)


class Station(EditorialRecord, Base):
    __tablename__ = "transport_stations"

    kind: Mapped[str] = mapped_column(String(10))


class Experience(EditorialRecord, Base):
    __tablename__ = "experiences"


class EditorialInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    destination_id: UUID
    names: LocalizedTitle
    source: VerifiedSource
    published: bool = False


class StationInput(EditorialInput):
    kind: StationKind
    coordinates: GeoPoint
    entrance: GeoPoint | None = None
    address: ShortText | None = None


class Organizer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: ShortText
    booking_url: HttpUrl
    checked_on: date
    price_estimate: Money | None = None


class ExperienceInput(EditorialInput):
    descriptions: LocalizedStory
    duration_minutes: int = Field(ge=1, le=1440)
    meeting_point: ShortText | None = None
    meeting_coordinates: GeoPoint | None = None
    itinerary: list[ShortText] = Field(min_length=1, max_length=20)
    inclusions: list[ShortText] = Field(default_factory=list, max_length=20)
    price_estimate: Money | None = None
    providers: list[Organizer] = Field(default_factory=list, max_length=15)


class StationEditorView(StationInput):
    station_id: UUID


class ExperienceEditorView(ExperienceInput):
    experience_id: UUID


class StationView(BaseModel):
    station_id: UUID
    destination_id: UUID
    kind: StationKind
    name: str
    coordinates: GeoPoint
    entrance: GeoPoint | None
    address: str | None
    source: VerifiedSource
    published: bool


class ExperienceSummary(BaseModel):
    experience_id: UUID
    destination_id: UUID
    name: str
    duration_minutes: int
    price_estimate: Money | None
    published: bool


class ExperienceView(ExperienceSummary):
    description: str
    meeting_point: str | None
    meeting_coordinates: GeoPoint | None
    itinerary: list[str]
    inclusions: list[str]
    source: VerifiedSource


class ProviderView(Organizer):
    availability: Literal["unknown"] = "unknown"


Record = TypeVar("Record", Station, Experience)


def view_station(row: Station, language: LanguageCode) -> StationView:
    return StationView(
        **row.details,
        station_id=row.id,
        destination_id=row.destination_id,
        published=row.published,
        kind=row.kind,
        name=row.details["names"][language],
    )


def summary(row: Experience, language: LanguageCode) -> ExperienceSummary:
    return ExperienceSummary(
        experience_id=row.id,
        destination_id=row.destination_id,
        name=row.details["names"][language],
        duration_minutes=row.details["duration_minutes"],
        price_estimate=row.details["price_estimate"],
        published=row.published,
    )


def view_experience(row: Experience, language: LanguageCode) -> ExperienceView:
    return ExperienceView(
        **summary(row, language).model_dump(),
        description=row.details["descriptions"][language],
        **{
            name: row.details[name]
            for name in (
                "meeting_point",
                "meeting_coordinates",
                "itinerary",
                "inclusions",
                "source",
            )
        },
    )


async def find_record(
    db: Database,
    model: type[Record],
    record_id: UUID,
    *,
    staff: bool = False,
) -> Record:
    stmt = select(model).where(model.id == record_id)
    if not staff:
        stmt = stmt.where(model.published.is_(True))
    else:
        stmt = stmt.with_for_update()
    row = await db.scalar(stmt)
    if row is None:
        raise ApiError(404, "catalog_entry_not_found", "Catalog entry not found.")
    return row


def listing(model, destination_id, cursor, limit, *, staff=False):
    stmt = select(model)
    if not staff:
        stmt = stmt.where(model.published.is_(True))
    if destination_id is not None:
        stmt = stmt.where(model.destination_id == destination_id)
    if cursor is not None:
        stmt = stmt.where(model.id > cursor)
    return stmt.order_by(model.id).limit(limit)


@router.get("/transport/stations")
async def list_stations(
    db: Database,
    destination_id: UUID | None = None,
    kind: StationKind | None = None,
    q: Annotated[str | None, Query(min_length=1, max_length=100)] = None,
    language: LanguageCode = "en",
    cursor: UUID | None = None,
    limit: PageLimit = 30,
) -> list[StationView]:
    stmt = listing(Station, destination_id, cursor, limit)
    if kind is not None:
        stmt = stmt.where(Station.kind == kind)
    if q is not None:
        stmt = stmt.where(
            func.lower(Station.details["names"][language].astext).contains(
                q.strip().lower(), autoescape=True
            )
        )
    return [view_station(row, language) for row in await db.scalars(stmt)]


@router.get("/transport/stations/{station_id}", responses=problem_responses(404))
async def read_station(
    station_id: UUID,
    db: Database,
    language: LanguageCode = "en",
) -> StationView:
    return view_station(await find_record(db, Station, station_id), language)


@router.get("/experiences", responses=problem_responses(401))
async def list_experiences(
    db: Database,
    _guest: ReadOnlyGuest,
    destination_id: UUID | None = None,
    language: LanguageCode = "en",
    cursor: UUID | None = None,
    limit: PageLimit = 30,
) -> list[ExperienceSummary]:
    stmt = listing(Experience, destination_id, cursor, limit)
    return [summary(row, language) for row in await db.scalars(stmt)]


@router.get("/experiences/{experience_id}", responses=problem_responses(401, 404))
async def read_experience(
    experience_id: UUID,
    db: Database,
    _guest: ReadOnlyGuest,
    language: LanguageCode = "en",
) -> ExperienceView:
    return view_experience(await find_record(db, Experience, experience_id), language)


@router.get("/experiences/{experience_id}/providers", responses=problem_responses(401, 404))
async def list_organizers(
    experience_id: UUID,
    db: Database,
    _guest: ReadOnlyGuest,
) -> list[ProviderView]:
    experience = await find_record(db, Experience, experience_id)
    return [ProviderView.model_validate(item) for item in experience.details["providers"]]


async def save_record(
    db: Database,
    model: type[Record],
    data: EditorialInput,
    admin: str,
    record_id: UUID | None = None,
) -> Record:
    if data.destination_id not in DESTINATIONS_BY_ID:
        raise ApiError(404, "destination_not_found", "The destination was not found.")
    row = model() if record_id is None else await find_record(db, model, record_id, staff=True)
    row.destination_id = data.destination_id
    row.published = data.published
    row.details = data.model_dump(mode="json", exclude={"destination_id", "published", "kind"})
    if isinstance(row, Station) and isinstance(data, StationInput):
        row.kind = data.kind
    db.add(row)
    await db.flush()
    log_upload(db, admin, row.id, "catalog.save", target_type=model.__tablename__)
    await db.commit()
    return row


@router.get("/admin/transport/stations", responses=AdminErrors)
async def admin_stations(
    db: Database,
    _admin: AuthenticatedAdmin,
    cursor: UUID | None = None,
    limit: PageLimit = 30,
) -> list[StationEditorView]:
    rows = await db.scalars(listing(Station, None, cursor, limit, staff=True))
    return [
        StationEditorView(
            **row.details,
            station_id=row.id,
            destination_id=row.destination_id,
            published=row.published,
            kind=row.kind,
        )
        for row in rows
    ]


@router.post("/admin/transport/stations", status_code=201, responses=AdminErrors)
async def create_station(
    data: StationInput, db: Database, admin: AuthenticatedAdmin
) -> StationView:
    return view_station(await save_record(db, Station, data, admin), "en")


@router.put("/admin/transport/stations/{station_id}", responses=AdminErrors)
async def update_station(
    station_id: UUID,
    data: StationInput,
    db: Database,
    admin: AuthenticatedAdmin,
) -> StationView:
    return view_station(await save_record(db, Station, data, admin, station_id), "en")


@router.get("/admin/experiences", responses=AdminErrors)
async def admin_experiences(
    db: Database,
    _admin: AuthenticatedAdmin,
    cursor: UUID | None = None,
    limit: PageLimit = 30,
) -> list[ExperienceEditorView]:
    rows = await db.scalars(listing(Experience, None, cursor, limit, staff=True))
    return [
        ExperienceEditorView(
            **row.details,
            experience_id=row.id,
            destination_id=row.destination_id,
            published=row.published,
        )
        for row in rows
    ]


@router.post("/admin/experiences", status_code=201, responses=AdminErrors)
async def create_experience(
    data: ExperienceInput,
    db: Database,
    admin: AuthenticatedAdmin,
) -> ExperienceView:
    return view_experience(await save_record(db, Experience, data, admin), "en")


@router.put("/admin/experiences/{experience_id}", responses=AdminErrors)
async def update_experience(
    experience_id: UUID,
    data: ExperienceInput,
    db: Database,
    admin: AuthenticatedAdmin,
) -> ExperienceView:
    return view_experience(await save_record(db, Experience, data, admin, experience_id), "en")
