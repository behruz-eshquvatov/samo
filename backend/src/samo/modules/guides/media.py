import asyncio
import re
from datetime import datetime
from hashlib import sha256
from io import BytesIO
from typing import Annotated, Literal
from uuid import UUID, uuid4
from zipfile import BadZipFile, ZipFile

from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel
from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    LargeBinary,
    String,
    UniqueConstraint,
    delete,
    func,
    select,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.admin import AuthenticatedAdmin
from samo.core.db import Base, Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.admin.models import AuditLog
from samo.modules.guests.router import ReadOnlyGuest
from samo.modules.guides.models import Guide
from samo.modules.places.models import Place
from samo.modules.platform.catalog import DESTINATIONS_BY_ID
from samo.modules.platform.schemas import LanguageCode

router = APIRouter(tags=["downloadable content"])
AudioFormat = Literal["mp3", "ogg", "wav"]
MIME_TYPES = {"zip": "application/zip", "mp3": "audio/mpeg", "ogg": "audio/ogg", "wav": "audio/wav"}
UPLOAD_BODY = {
    "requestBody": {
        "required": True,
        "content": {"application/octet-stream": {"schema": {"type": "string", "format": "binary"}}},
    }
}
MEDIA_ERRORS = problem_responses(401, 403, 404, 408, 409, 413, 415)


class MediaAsset(Base):
    __tablename__ = "media_assets"
    __table_args__ = (
        UniqueConstraint("guide_id", "language", name="uq_media_guide_language"),
        UniqueConstraint("destination_id", "version", name="uq_media_destination_version"),
        CheckConstraint(
            "(guide_id IS NOT NULL AND language IS NOT NULL AND destination_id IS NULL "
            "AND version IS NULL AND format IN ('mp3', 'ogg', 'wav')) OR "
            "(guide_id IS NULL AND language IS NULL AND destination_id IS NOT NULL "
            "AND version IS NOT NULL AND format = 'zip')",
            name="ck_media_asset_kind",
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    guide_id: Mapped[UUID | None] = mapped_column(ForeignKey("guides.id", ondelete="CASCADE"))
    language: Mapped[str | None] = mapped_column(String(2))
    destination_id: Mapped[UUID | None]
    version: Mapped[str | None] = mapped_column(String(40))
    format: Mapped[str] = mapped_column(String(3))
    size_bytes: Mapped[int]
    sha256: Mapped[str] = mapped_column(String(64))
    content: Mapped[bytes] = mapped_column(LargeBinary, deferred=True, nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class MediaFile(BaseModel):
    asset_id: UUID
    download_url: str
    content_type: str
    size_bytes: int
    sha256: str


class OfflinePack(BaseModel):
    pack_id: UUID
    destination_id: UUID
    version: str
    size_bytes: int
    uploaded_at: datetime


class PackManifest(OfflinePack):
    files: list[MediaFile]


class GuideAudio(MediaFile):
    guide_id: UUID
    language: LanguageCode


def missing_asset() -> ApiError:
    return ApiError(404, "media_not_found", "The requested file is unavailable.")


def file_view(asset: MediaAsset) -> MediaFile:
    return MediaFile(
        asset_id=asset.id,
        download_url=f"/api/v1/media/{asset.id}",
        content_type=MIME_TYPES[asset.format],
        size_bytes=asset.size_bytes,
        sha256=asset.sha256,
    )


def pack_view(asset: MediaAsset) -> OfflinePack:
    return OfflinePack(
        pack_id=asset.id,
        destination_id=asset.destination_id,
        version=asset.version,
        size_bytes=asset.size_bytes,
        uploaded_at=asset.uploaded_at,
    )


async def read_upload(request: Request, *, max_bytes: int | None = None) -> bytes:
    if request.headers.get("content-type", "").split(";")[0] != "application/octet-stream":
        raise ApiError(415, "unsupported_upload_type", "Send the file as application/octet-stream.")
    limit = request.app.state.settings.media_upload_max_bytes
    if max_bytes is not None:
        limit = min(limit, max_bytes)
    length = request.headers.get("content-length", "")
    if length.isascii() and length.isdecimal() and (len(length) > 12 or int(length) > limit):
        raise ApiError(413, "media_too_large", "File exceeds the configured size limit.")
    data = bytearray()
    try:
        async with asyncio.timeout(60):
            async for chunk in request.stream():
                if len(data) + len(chunk) > limit:
                    raise ApiError(
                        413, "media_too_large", "File exceeds the configured size limit."
                    )
                data.extend(chunk)
    except TimeoutError:
        raise ApiError(408, "upload_timeout", "The upload did not finish in time.") from None
    return bytes(data)


def valid_zip(data: bytes) -> bool:
    if not data.startswith(b"PK\x03\x04"):
        return False
    try:
        with ZipFile(BytesIO(data)) as archive:
            entries = archive.infolist()
            return bool(entries) and any(not entry.is_dir() for entry in entries)
    except (BadZipFile, ValueError, NotImplementedError, UnicodeError):
        return False


def valid_audio(data: bytes, format: AudioFormat) -> bool:
    if format == "wav":
        return len(data) >= 44 and data[:4] == b"RIFF" and data[8:12] == b"WAVE"
    if format == "ogg":
        return len(data) >= 27 and data[:4] == b"OggS"
    return len(data) >= 10 and (data[:3] == b"ID3" or (data[0] == 255 and data[1] & 0xE0 == 0xE0))


def log_upload(
    db: Database, actor: str, asset_id: UUID, action: str, *, target_type: str = "media"
) -> None:
    db.add(
        AuditLog(
            actor_id=actor,
            actor_type="staff",
            action=action,
            target_type=target_type,
            target_id=str(asset_id),
        )
    )


@router.put(
    "/admin/guides/{guide_id}/audio/{language}", openapi_extra=UPLOAD_BODY, responses=MEDIA_ERRORS
)
async def upload_guide_audio(
    guide_id: UUID,
    language: LanguageCode,
    format: AudioFormat,
    request: Request,
    db: Database,
    admin: AuthenticatedAdmin,
) -> GuideAudio:
    data = await read_upload(request)
    if not valid_audio(data, format):
        raise ApiError(422, "invalid_audio_file", "The file does not match the selected format.")
    if await db.scalar(select(Guide.id).where(Guide.id == guide_id).with_for_update()) is None:
        raise ApiError(404, "guide_not_found", "The guide was not found.")
    await db.execute(
        delete(MediaAsset).where(MediaAsset.guide_id == guide_id, MediaAsset.language == language)
    )
    asset = MediaAsset(
        guide_id=guide_id,
        language=language,
        format=format,
        content=data,
        size_bytes=len(data),
        sha256=sha256(data).hexdigest(),
    )
    db.add(asset)
    await db.flush()
    log_upload(db, admin, asset.id, "guide_audio.upload")
    result = GuideAudio(**file_view(asset).model_dump(), guide_id=guide_id, language=language)
    await db.commit()
    return result


@router.post(
    "/admin/offline/packs", status_code=201, openapi_extra=UPLOAD_BODY, responses=MEDIA_ERRORS
)
async def upload_offline_pack(
    destination_id: UUID,
    version: Annotated[str, Query(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$")],
    request: Request,
    db: Database,
    admin: AuthenticatedAdmin,
) -> PackManifest:
    if destination_id not in DESTINATIONS_BY_ID:
        raise ApiError(404, "destination_not_found", "The destination was not found.")
    data = await read_upload(request)
    if not await asyncio.to_thread(valid_zip, data):
        raise ApiError(422, "invalid_pack_file", "Upload a non-empty ZIP archive.")
    asset = await db.scalar(
        insert(MediaAsset)
        .values(
            destination_id=destination_id,
            version=version,
            format="zip",
            content=data,
            size_bytes=len(data),
            sha256=sha256(data).hexdigest(),
        )
        .on_conflict_do_nothing(constraint="uq_media_destination_version")
        .returning(MediaAsset)
    )
    if asset is None:
        raise ApiError(409, "pack_version_exists", "Upload an updated package with a new version.")
    log_upload(db, admin, asset.id, "offline_pack.upload")
    result = PackManifest(**pack_view(asset).model_dump(), files=[file_view(asset)])
    await db.commit()
    return result


@router.delete(
    "/admin/media/{asset_id}", status_code=204, responses=problem_responses(401, 403, 404)
)
async def remove_media(asset_id: UUID, db: Database, admin: AuthenticatedAdmin) -> Response:
    removed = await db.scalar(
        delete(MediaAsset).where(MediaAsset.id == asset_id).returning(MediaAsset.id)
    )
    if removed is None:
        raise missing_asset()
    log_upload(db, admin, asset_id, "media.remove")
    await db.commit()
    return Response(status_code=204)


@router.get("/offline/packs")
async def list_offline_packs(
    db: Database,
    destination_id: UUID | None = None,
    cursor: UUID | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[OfflinePack]:
    stmt = select(MediaAsset).where(MediaAsset.format == "zip")
    if destination_id is not None:
        stmt = stmt.where(MediaAsset.destination_id == destination_id)
    if cursor is not None:
        stmt = stmt.where(MediaAsset.id > cursor)
    return [
        pack_view(asset) for asset in await db.scalars(stmt.order_by(MediaAsset.id).limit(limit))
    ]


@router.get("/offline/packs/{pack_id}/manifest", responses=problem_responses(401, 404))
async def get_manifest(pack_id: UUID, db: Database, _guest: ReadOnlyGuest) -> PackManifest:
    asset = await db.scalar(
        select(MediaAsset).where(MediaAsset.id == pack_id, MediaAsset.format == "zip")
    )
    if asset is None:
        raise missing_asset()
    return PackManifest(**pack_view(asset).model_dump(), files=[file_view(asset)])


def published_audio(stmt):
    return (
        stmt.join(Guide, MediaAsset.guide_id == Guide.id)
        .join(Place, Guide.place_id == Place.id)
        .where(Guide.published.is_(True), Place.published.is_(True))
    )


@router.get("/guides/{guide_id}/audio", responses=problem_responses(401, 404))
async def get_guide_audio(
    guide_id: UUID, db: Database, _guest: ReadOnlyGuest, language: LanguageCode = "en"
) -> GuideAudio:
    asset = await db.scalar(
        published_audio(select(MediaAsset)).where(
            MediaAsset.guide_id == guide_id, MediaAsset.language == language
        )
    )
    if asset is None:
        raise missing_asset()
    return GuideAudio(**file_view(asset).model_dump(), guide_id=guide_id, language=language)


@router.get(
    "/media/{asset_id}",
    response_class=Response,
    responses={
        **problem_responses(401, 404),
        200: {
            "content": {
                "application/octet-stream": {"schema": {"type": "string", "format": "binary"}}
            }
        },
        206: {"description": "Partial file"},
        416: {"description": "Range not satisfiable"},
    },
)
async def download_media(
    asset_id: UUID, request: Request, db: Database, _guest: ReadOnlyGuest
) -> Response:
    stmt = select(MediaAsset.format, MediaAsset.size_bytes, MediaAsset.sha256).where(
        MediaAsset.id == asset_id
    )
    visible_audio = (
        select(Guide.id)
        .join(Place, Guide.place_id == Place.id)
        .where(
            Guide.id == MediaAsset.guide_id,
            Guide.published.is_(True),
            Place.published.is_(True),
        )
        .exists()
    )
    row = (await db.execute(stmt.where((MediaAsset.format == "zip") | visible_audio))).one_or_none()
    if row is None:
        raise missing_asset()
    format, size, digest = row
    headers = {
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, no-store",
        "ETag": f'"{digest}"',
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": f'attachment; filename="{asset_id}.{format}"',
    }
    range_header = request.headers.get("range")
    if range_header and request.headers.get("if-range", headers["ETag"]) == headers["ETag"]:
        bounds = byte_range(range_header, size)
        if bounds is None:
            return Response(
                status_code=416, headers={**headers, "Content-Range": f"bytes */{size}"}
            )
        start, end = bounds
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"
        content = func.substring(MediaAsset.content, start + 1, end - start + 1)
        status = 206
    else:
        content, status = MediaAsset.content, 200
    data = await db.scalar(
        select(content).where(
            MediaAsset.id == asset_id, (MediaAsset.format == "zip") | visible_audio
        )
    )
    if data is None:
        raise missing_asset()
    return Response(data, status_code=status, media_type=MIME_TYPES[format], headers=headers)


def byte_range(header: str, size: int) -> tuple[int, int] | None:
    match = re.fullmatch(r"bytes=([0-9]{0,12})-([0-9]{0,12})", header)
    if match is None or not any(match.groups()):
        return None
    first, last = match.groups()
    if first:
        start, end = int(first), min(int(last), size - 1) if last else size - 1
    elif int(last):
        start, end = max(0, size - int(last)), size - 1
    else:
        return None
    return (start, end) if start <= end else None
