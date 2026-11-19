from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.guests.schemas import Money
from samo.modules.platform.catalog import DESTINATIONS_BY_ID
from samo.modules.platform.schemas import LanguageCode
from samo.modules.stays.models import StayListing
from samo.modules.stays.schemas import (
    Coordinates,
    ListingSource,
    NightlyEstimate,
    StayDetail,
    StayResults,
    StaySearch,
    StaySummary,
)


def summarize(stay: StayListing) -> StaySummary:
    coordinates = None
    if stay.lat is not None and stay.lon is not None:
        coordinates = Coordinates(lat=stay.lat, lon=stay.lon)

    estimate = None
    if stay.nightly_amount is not None and stay.currency is not None:
        estimate = NightlyEstimate(
            price=Money(amount=stay.nightly_amount, currency=stay.currency),
            source=ListingSource.model_validate(stay.price_source),
        )

    return StaySummary(
        stay_id=stay.id,
        destination_id=stay.destination_id,
        kind=stay.kind,
        name=stay.name,
        address=stay.address,
        coordinates=coordinates,
        amenities=stay.amenities,
        website_url=stay.website_url,
        nightly_estimate=estimate,
    )


async def search_stays(db: AsyncSession, filters: StaySearch) -> StayResults:
    if filters.destination_id not in DESTINATIONS_BY_ID:
        raise ApiError(404, "destination_not_found", "The destination was not found.")

    query = select(StayListing).where(StayListing.destination_id == filters.destination_id)
    if filters.kind is not None:
        query = query.where(StayListing.kind == filters.kind)
    if filters.amenities:
        query = query.where(StayListing.amenities.contains(filters.amenities))

    warnings = ["room_availability_unknown"]
    nights = filters.stay_nights
    if filters.max_total_price is not None:
        assert nights is not None
        query = query.where(
            StayListing.currency == filters.currency,
            StayListing.nightly_amount * nights <= filters.max_total_price,
        )
        warnings.append("budget_filter_uses_published_estimates_only")

    if filters.cursor is not None:
        cursor_query = query.with_only_columns(StayListing.id).where(
            StayListing.id == filters.cursor
        )
        if await db.scalar(cursor_query) is None:
            raise ApiError(400, "invalid_cursor", "Use the preceding cursor for this stay search.")
        query = query.where(StayListing.id > filters.cursor)

    rows = (await db.scalars(query.order_by(StayListing.id).limit(filters.limit + 1))).all()
    return StayResults(
        items=[summarize(stay) for stay in rows[: filters.limit]],
        next_cursor=rows[filters.limit - 1].id if len(rows) > filters.limit else None,
        check_in=filters.check_in,
        check_out=filters.check_out,
        nights=nights,
        warnings=warnings,
    )


async def get_stay(db: AsyncSession, stay_id: UUID, language: LanguageCode) -> StayDetail:
    stay = await db.get(StayListing, stay_id)
    if stay is None:
        raise ApiError(404, "stay_not_found", "The stay was not found.")
    resolved_language = language if language in stay.descriptions else "en"
    return StayDetail(
        **summarize(stay).model_dump(),
        language=resolved_language,
        description=stay.descriptions[resolved_language],
        sources=[ListingSource.model_validate(source) for source in stay.sources],
    )
