import asyncio
from datetime import datetime
from hashlib import sha256
from io import BytesIO
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Query, Request, Response
from PIL import Image
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import DateTime, ForeignKey, Index, LargeBinary, String, func, select, text, update
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.admin import AuthenticatedAdmin, StaffBearer, require_admin
from samo.core.db import Base, Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guides.media import MEDIA_ERRORS, UPLOAD_BODY, log_upload, read_upload
from samo.modules.places.models import Place

router = APIRouter(tags=["place photos"])
IMAGE_TYPES = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
MAX_PHOTOS = 30
MAX_PIXELS = 20_000_000


class PlacePhoto(Base):
    __tablename__ = "place_photos"
    __table_args__ = (
        Index("uq_place_photo_cover", "place_id", unique=True, postgresql_where=text("is_cover")),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    place_id: Mapped[UUID] = mapped_column(ForeignKey("places.id", ondelete="CASCADE"), index=True)
    author: Mapped[str] = mapped_column(String(160))
    license: Mapped[str] = mapped_column(String(240))
    caption: Mapped[str | None] = mapped_column(String(500))
    is_cover: Mapped[bool]
    content_type: Mapped[str] = mapped_column(String(20))
    width: Mapped[int]
    height: Mapped[int]
    size_bytes: Mapped[int]
    sha256: Mapped[str] = mapped_column(String(64))
    content: Mapped[bytes] = mapped_column(LargeBinary, deferred=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class PhotoMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")
    author: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    license: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
    caption: Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=500)] = None
    make_cover: bool = False


class PlacePhotoView(BaseModel):
    photo_id: UUID
    place_id: UUID
    url: str
    author: str
    license: str
    caption: str | None
    is_cover: bool
    content_type: str
    width: int
    height: int
    size_bytes: int


def photo_view(photo: PlacePhoto) -> PlacePhotoView:
    return PlacePhotoView(
        photo_id=photo.id,
        place_id=photo.place_id,
        url=f"/api/v1/places/{photo.place_id}/photos/{photo.id}/image",
        author=photo.author,
        license=photo.license,
        caption=photo.caption,
        is_cover=photo.is_cover,
        content_type=photo.content_type,
        width=photo.width,
        height=photo.height,
        size_bytes=photo.size_bytes,
    )


def inspect_image(data: bytes) -> tuple[str, int, int]:
    try:
        with Image.open(BytesIO(data), formats=list(IMAGE_TYPES)) as image:
            width, height = image.size
            if not 0 < width * height <= MAX_PIXELS or getattr(image, "is_animated", False):
                raise ValueError
            image_format = image.format
            image.verify()
        # Some formats defer pixel validation to decoding.
        with Image.open(BytesIO(data), formats=[image_format]) as image:
            image.load()
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise ApiError(
            422, "invalid_place_photo", "Upload a single JPEG, PNG, or WebP up to 20 megapixels."
        ) from None
    return IMAGE_TYPES[image_format], width, height


async def find_place(db: Database, place_id: UUID, *, admin: bool = False, lock: bool = False):
    stmt = select(Place.id).where(Place.id == place_id)
    if not admin:
        stmt = stmt.where(Place.published.is_(True))
    if lock:
        stmt = stmt.with_for_update()
    if await db.scalar(stmt) is None:
        raise ApiError(404, "place_not_found", "The place was not found.")


async def gallery(db: Database, place_id: UUID, *, admin: bool = False) -> list[PlacePhotoView]:
    await find_place(db, place_id, admin=admin)
    stmt = select(PlacePhoto).join(Place).where(PlacePhoto.place_id == place_id)
    if not admin:
        stmt = stmt.where(Place.published.is_(True))
    photos = await db.scalars(
        stmt.order_by(PlacePhoto.is_cover.desc(), PlacePhoto.created_at, PlacePhoto.id)
    )
    return [photo_view(photo) for photo in photos]


@router.get("/places/{place_id}/photos", responses=problem_responses(404))
async def list_place_photos(place_id: UUID, db: Database) -> list[PlacePhotoView]:
    return await gallery(db, place_id)


@router.get("/admin/places/{place_id}/photos", responses=problem_responses(401, 403, 404))
async def list_admin_place_photos(
    place_id: UUID, db: Database, _admin: AuthenticatedAdmin
) -> list[PlacePhotoView]:
    return await gallery(db, place_id, admin=True)


@router.post(
    "/admin/places/{place_id}/photos",
    status_code=201,
    openapi_extra=UPLOAD_BODY,
    responses=MEDIA_ERRORS,
)
async def upload_place_photo(
    place_id: UUID,
    metadata: Annotated[PhotoMetadata, Query()],
    request: Request,
    db: Database,
    admin: AuthenticatedAdmin,
) -> PlacePhotoView:
    data = await read_upload(request)
    content_type, width, height = await asyncio.to_thread(inspect_image, data)
    await find_place(db, place_id, admin=True, lock=True)
    count = await db.scalar(
        select(func.count()).select_from(PlacePhoto).where(PlacePhoto.place_id == place_id)
    )
    if count >= MAX_PHOTOS:
        raise ApiError(409, "photo_limit", "A place can have up to 30 photos.")
    is_cover = metadata.make_cover or count == 0
    if is_cover:
        await clear_cover(db, place_id)
    photo = PlacePhoto(
        place_id=place_id,
        author=metadata.author,
        license=metadata.license,
        caption=metadata.caption,
        is_cover=is_cover,
        content_type=content_type,
        width=width,
        height=height,
        size_bytes=len(data),
        sha256=sha256(data).hexdigest(),
        content=data,
    )
    db.add(photo)
    await db.flush()
    log_upload(db, admin, photo.id, "place_photo.upload", target_type="place_photo")
    result = photo_view(photo)
    await db.commit()
    return result


async def clear_cover(db: Database, place_id: UUID) -> None:
    await db.execute(
        update(PlacePhoto)
        .where(PlacePhoto.place_id == place_id, PlacePhoto.is_cover.is_(True))
        .values(is_cover=False)
    )


def missing_photo() -> ApiError:
    return ApiError(404, "photo_not_found", "The photo was not found.")


async def photo_for_edit(db: Database, place_id: UUID, photo_id: UUID) -> PlacePhoto:
    await find_place(db, place_id, admin=True, lock=True)
    photo = await db.scalar(
        select(PlacePhoto).where(PlacePhoto.id == photo_id, PlacePhoto.place_id == place_id)
    )
    if photo is None:
        raise missing_photo()
    return photo


@router.put(
    "/admin/places/{place_id}/photos/{photo_id}", responses=problem_responses(401, 403, 404)
)
async def edit_place_photo(
    place_id: UUID,
    photo_id: UUID,
    metadata: PhotoMetadata,
    db: Database,
    admin: AuthenticatedAdmin,
) -> PlacePhotoView:
    photo = await photo_for_edit(db, place_id, photo_id)
    photo.author, photo.license, photo.caption = metadata.author, metadata.license, metadata.caption
    if metadata.make_cover and not photo.is_cover:
        await clear_cover(db, place_id)
        photo.is_cover = True
    result = photo_view(photo)
    log_upload(db, admin, photo.id, "place_photo.update", target_type="place_photo")
    await db.commit()
    return result


@router.delete(
    "/admin/places/{place_id}/photos/{photo_id}",
    status_code=204,
    responses=problem_responses(401, 403, 404),
)
async def delete_place_photo(
    place_id: UUID, photo_id: UUID, db: Database, admin: AuthenticatedAdmin
) -> Response:
    photo = await photo_for_edit(db, place_id, photo_id)
    await db.delete(photo)
    if photo.is_cover:
        await db.flush()
        replacement = await db.scalar(
            select(PlacePhoto)
            .where(PlacePhoto.place_id == place_id)
            .order_by(PlacePhoto.created_at, PlacePhoto.id)
            .limit(1)
        )
        if replacement is not None:
            replacement.is_cover = True
    log_upload(db, admin, photo_id, "place_photo.remove", target_type="place_photo")
    await db.commit()
    return Response(status_code=204)


@router.get(
    "/places/{place_id}/photos/{photo_id}/image",
    response_class=Response,
    openapi_extra={"security": [{}]},
    responses={
        **problem_responses(401, 403, 404),
        200: {
            "content": {
                media_type: {"schema": {"type": "string", "format": "binary"}}
                for media_type in IMAGE_TYPES.values()
            }
        },
    },
)
async def download_place_photo(
    place_id: UUID,
    photo_id: UUID,
    db: Database,
    request: Request,
    credentials: StaffBearer,
) -> Response:
    stmt = (
        select(PlacePhoto.content_type, PlacePhoto.content, PlacePhoto.sha256)
        .join(Place)
        .where(PlacePhoto.id == photo_id, PlacePhoto.place_id == place_id)
    )
    row = (await db.execute(stmt.where(Place.published.is_(True)))).one_or_none()
    if row is None and credentials is not None:
        await require_admin(request, credentials)
        row = (await db.execute(stmt)).one_or_none()
    if row is None:
        raise missing_photo()
    content_type, content, digest = row
    return Response(
        content,
        media_type=content_type,
        headers={
            "ETag": f'"{digest}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
