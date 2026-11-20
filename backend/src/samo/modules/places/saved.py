from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import delete, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.places.models import Place, SavedPlace
from samo.modules.places.repository import invalid_cursor, latitude, longitude
from samo.modules.places.schemas import SavedPlaceItem, SavedPlacesPage, SavedPlacesQuery
from samo.modules.places.service import summarize
from samo.modules.platform.schemas import LanguageCode


async def list_saved_places(
    db: AsyncSession, guest_id: UUID, filters: SavedPlacesQuery
) -> SavedPlacesPage:
    query = (
        select(Place, latitude, longitude, SavedPlace.saved_at)
        .join(SavedPlace, SavedPlace.place_id == Place.id)
        .where(SavedPlace.guest_id == guest_id, Place.published.is_(True))
    )
    if filters.cursor is not None:
        start = await db.get(SavedPlace, (guest_id, filters.cursor))
        if start is None:
            raise invalid_cursor()
        query = query.where(
            tuple_(SavedPlace.saved_at, SavedPlace.place_id) < (start.saved_at, start.place_id)
        )

    query = query.order_by(SavedPlace.saved_at.desc(), SavedPlace.place_id.desc()).limit(
        filters.limit + 1
    )
    rows = (await db.execute(query)).all()
    return SavedPlacesPage(
        items=[
            SavedPlaceItem(
                place=summarize(place, lat, lon, filters.language),
                saved_at=saved_at.astimezone(UTC),
            )
            for place, lat, lon, saved_at in rows[: filters.limit]
        ],
        next_cursor=rows[filters.limit - 1][0].id if len(rows) > filters.limit else None,
    )


async def save_place(
    db: AsyncSession, guest_id: UUID, place_id: UUID, language: LanguageCode
) -> tuple[SavedPlaceItem, bool]:
    # Keep the referenced catalog entry present until the bookmark commits.
    query = (
        select(Place, latitude, longitude)
        .where(Place.id == place_id, Place.published.is_(True))
        .with_for_update(read=True, key_share=True)
    )
    row = (await db.execute(query)).one_or_none()
    if row is None:
        raise ApiError(404, "place_not_found", "The place was not found.")
    place, lat, lon = row

    # The authenticated write locks the guest row, serializing mutations to this list.
    bookmark = await db.get(SavedPlace, (guest_id, place_id))
    created = bookmark is None
    if bookmark is None:
        bookmark = SavedPlace(guest_id=guest_id, place_id=place_id, saved_at=datetime.now(UTC))
        db.add(bookmark)
    result = SavedPlaceItem(
        place=summarize(place, lat, lon, language), saved_at=bookmark.saved_at.astimezone(UTC)
    )
    await db.commit()
    return result, created


async def remove_saved_place(db: AsyncSession, guest_id: UUID, place_id: UUID) -> None:
    await db.execute(
        delete(SavedPlace).where(SavedPlace.guest_id == guest_id, SavedPlace.place_id == place_id)
    )
    await db.commit()
