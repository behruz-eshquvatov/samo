from uuid import UUID

from geoalchemy2 import Geography, Geometry
from sqlalchemy import Select, cast, func, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.places.models import Place
from samo.modules.places.schemas import NearbyFilters, PlaceFilters

point_geometry = cast(Place.location, Geometry(geometry_type="POINT", srid=4326))
latitude = func.ST_Y(point_geometry)
longitude = func.ST_X(point_geometry)


def geography_point(lat: float, lon: float):
    return cast(
        func.ST_SetSRID(func.ST_MakePoint(lon, lat), 4326),
        Geography(geometry_type="POINT", srid=4326, spatial_index=False),
    )


def apply_filters(query: Select, filters: PlaceFilters) -> Select:
    query = query.where(Place.published.is_(True))
    if filters.destination_id is not None:
        query = query.where(Place.destination_id == filters.destination_id)
    if filters.category is not None:
        query = query.where(Place.category == filters.category)
    if filters.tag is not None:
        query = query.where(Place.tags.contains([filters.tag]))
    if filters.dish is not None:
        query = query.where(Place.dishes.has_key(filters.dish))  # noqa: W601
    if filters.wheelchair_accessible is not None:
        query = query.where(Place.wheelchair_accessible == filters.wheelchair_accessible)
    if filters.max_price is not None:
        query = query.where(
            Place.currency == filters.currency, Place.price_max <= filters.max_price
        )
    return query


def invalid_cursor() -> ApiError:
    return ApiError(400, "invalid_cursor", "Use the cursor from the preceding page of this search.")


async def list_places(db: AsyncSession, filters: PlaceFilters):
    query = apply_filters(select(Place, latitude, longitude), filters)
    if filters.cursor is not None:
        cursor_query = query.with_only_columns(Place.id).where(Place.id == filters.cursor)
        if await db.scalar(cursor_query) is None:
            raise invalid_cursor()
        query = query.where(Place.id > filters.cursor)
    return (await db.execute(query.order_by(Place.id).limit(filters.limit + 1))).all()


async def list_nearby(db: AsyncSession, filters: NearbyFilters):
    origin = geography_point(filters.lat, filters.lon)
    distance = func.ST_Distance(Place.location, origin)
    query = apply_filters(select(Place, latitude, longitude, distance), filters).where(
        func.ST_DWithin(Place.location, origin, filters.radius_m)
    )
    if filters.cursor is not None:
        cursor_query = query.with_only_columns(distance).where(Place.id == filters.cursor)
        distance_at_cursor = await db.scalar(cursor_query)
        if distance_at_cursor is None:
            raise invalid_cursor()
        query = query.where(tuple_(distance, Place.id) > (distance_at_cursor, filters.cursor))

    order = query.order_by(distance, Place.id).limit(filters.limit + 1)
    return (await db.execute(order)).all()


async def find_place(db: AsyncSession, place_id: UUID, *, include_draft: bool = False):
    query = select(Place, latitude, longitude).where(Place.id == place_id)
    if not include_draft:
        query = query.where(Place.published.is_(True))
    return (await db.execute(query)).one_or_none()
