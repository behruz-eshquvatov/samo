from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from sqlalchemy import func, select, tuple_

from samo.core.db import Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.guides.models import Guide
from samo.modules.guides.schemas import (
    GuideDetail,
    GuideQuery,
    GuideTrigger,
    NearbyGuide,
    NearbyGuides,
)
from samo.modules.places.models import Place
from samo.modules.places.repository import geography_point, invalid_cursor, latitude, longitude
from samo.modules.places.schemas import Coordinates
from samo.modules.platform.schemas import LanguageCode

router = APIRouter(prefix="/guides", tags=["guides"])


def guide_trigger(guide: Guide, lat: float, lon: float, language: LanguageCode) -> GuideTrigger:
    return GuideTrigger(
        guide_id=guide.id,
        place_id=guide.place_id,
        title=guide.titles[language],
        coordinates=Coordinates(lat=lat, lon=lon),
        radius_m=guide.radius_m,
        version=guide.version,
    )


@router.get("/nearby", responses=problem_responses(400, 401))
async def nearby_guides(
    filters: Annotated[GuideQuery, Query()], db: Database, _guest: AuthenticatedGuest
) -> NearbyGuides:
    return await find_nearby_guides(filters, db)


async def find_nearby_guides(filters: GuideQuery, db: Database) -> NearbyGuides:
    origin = geography_point(filters.lat, filters.lon)
    distance = func.ST_Distance(Place.location, origin)
    query = select(Guide, latitude, longitude, distance).join(Place, Place.id == Guide.place_id)
    query = query.where(
        func.ST_DWithin(Place.location, origin, filters.radius_m),
        Guide.published.is_(True),
        Place.published.is_(True),
    )
    if filters.cursor is not None:
        offset = await db.scalar(
            query.with_only_columns(distance).where(Guide.id == filters.cursor)
        )
        if offset is None:
            raise invalid_cursor()
        query = query.where(tuple_(distance, Guide.id) > (offset, filters.cursor))
    rows = (await db.execute(query.order_by(distance, Guide.id).limit(filters.limit + 1))).all()
    return NearbyGuides(
        items=[
            NearbyGuide(
                **guide_trigger(guide, lat, lon, filters.language).model_dump(),
                distance_m=round(meters, 1),
            )
            for guide, lat, lon, meters in rows[: filters.limit]
        ],
        next_cursor=rows[filters.limit - 1][0].id if len(rows) > filters.limit else None,
    )


@router.get("/{guide_id}", responses=problem_responses(404))
async def read_guide(guide_id: UUID, db: Database, language: LanguageCode = "en") -> GuideDetail:
    return await guide_details(guide_id, db, language)


@router.get("/{guide_id}/related", responses=problem_responses(404))
async def related_guides(
    guide_id: UUID,
    db: Database,
    language: LanguageCode = "en",
    limit: Annotated[int, Query(ge=1, le=30)] = 10,
) -> list[NearbyGuide]:
    current = await guide_details(guide_id, db, language)
    results = await find_nearby_guides(
        GuideQuery(
            lat=current.coordinates.lat,
            lon=current.coordinates.lon,
            consent_location="true",
            limit=limit + 1,
            language=language,
        ),
        db,
    )
    return [item for item in results.items if item.guide_id != guide_id][:limit]


async def guide_details(
    guide_id: UUID, db: Database, language: LanguageCode = "en", *, include_draft: bool = False
) -> GuideDetail:
    query = (
        select(Guide, latitude, longitude)
        .join(Place, Place.id == Guide.place_id)
        .where(Guide.id == guide_id)
    )
    if not include_draft:
        query = query.where(Guide.published.is_(True), Place.published.is_(True))
    row = (await db.execute(query)).one_or_none()
    if row is None:
        raise ApiError(404, "guide_not_found", "The guide was not found.")
    guide, lat, lon = row
    return GuideDetail(
        **guide_trigger(guide, lat, lon, language).model_dump(),
        language=language,
        story=guide.stories[language],
        sources=guide.sources,
    )
