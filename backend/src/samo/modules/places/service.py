from typing import TypeVar
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.places import repository
from samo.modules.places.models import Place
from samo.modules.places.schemas import (
    Coordinates,
    NearbyFilters,
    NearbyPlace,
    OpeningHours,
    PlaceCategory,
    PlaceDetail,
    PlaceFilters,
    PlacePage,
    PlaceSummary,
    PriceRange,
    Source,
)
from samo.modules.platform.schemas import LanguageCode

PLACE_CATEGORIES = (
    PlaceCategory(
        code="landmark",
        names={"en": "Landmark", "uz": "Diqqatga sazovor joy", "ru": "Достопримечательность"},
    ),
    PlaceCategory(code="market", names={"en": "Market", "uz": "Bozor", "ru": "Базар"}),
    PlaceCategory(code="museum", names={"en": "Museum", "uz": "Muzey", "ru": "Музей"}),
    PlaceCategory(
        code="religious_site",
        names={"en": "Religious site", "uz": "Ziyoratgoh", "ru": "Религиозный объект"},
    ),
    PlaceCategory(
        code="restaurant", names={"en": "Restaurant", "uz": "Restoran", "ru": "Ресторан"}
    ),
)
T = TypeVar("T", bound=PlaceSummary)


def summarize(place: Place, lat: float, lon: float, language: LanguageCode) -> PlaceSummary:
    price = None
    if place.price_source is not None:
        assert place.price_min is not None and place.price_max is not None
        assert place.currency is not None
        price = PriceRange(
            min_amount=place.price_min,
            max_amount=place.price_max,
            currency=place.currency,
            source=Source.model_validate(place.price_source),
        )
    return PlaceSummary(
        place_id=place.id,
        destination_id=place.destination_id,
        category=place.category,
        tags=place.tags or [],
        name=place.names.get(language, place.names["en"]),
        coordinates=Coordinates(lat=lat, lon=lon),
        location_source=Source.model_validate(place.location_source),
        wheelchair_accessible=place.wheelchair_accessible,
        accessibility_source=(
            Source.model_validate(place.accessibility_source)
            if place.accessibility_source
            else None
        ),
        price_range=price,
        opening_hours=OpeningHours.model_validate(place.opening_hours)
        if place.opening_hours
        else None,
        dishes={code: Source.model_validate(source) for code, source in place.dishes.items()},
    )


def page(items: list[T], limit: int) -> PlacePage[T]:
    return PlacePage(
        items=items[:limit], next_cursor=items[limit - 1].place_id if len(items) > limit else None
    )


async def browse_places(db: AsyncSession, filters: PlaceFilters) -> PlacePage[PlaceSummary]:
    rows = await repository.list_places(db, filters)
    return page(
        [summarize(place, lat, lon, filters.language) for place, lat, lon in rows],
        filters.limit,
    )


async def nearby_places(db: AsyncSession, filters: NearbyFilters) -> PlacePage[NearbyPlace]:
    rows = await repository.list_nearby(db, filters)
    items = [
        NearbyPlace(
            **summarize(place, lat, lon, filters.language).model_dump(),
            distance_m=round(distance, 1),
        )
        for place, lat, lon, distance in rows
    ]
    return page(items, filters.limit)


async def place_details(
    db: AsyncSession, place_id: UUID, language: LanguageCode, *, include_draft: bool = False
) -> PlaceDetail:
    row = await repository.find_place(db, place_id, include_draft=include_draft)
    if row is None:
        raise ApiError(404, "place_not_found", "The place was not found.")
    place, lat, lon = row
    return PlaceDetail(
        **summarize(place, lat, lon, language).model_dump(),
        description=place.descriptions.get(language, place.descriptions["en"]),
        identity_source=Source.model_validate(place.identity_source),
    )
