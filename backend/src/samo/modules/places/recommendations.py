from typing import Annotated, Literal, Self

from fastapi import APIRouter, Query
from pydantic import Field, model_validator
from sqlalchemy import case, func, literal, select, tuple_

from samo.core.db import Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.models import GuestSession
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.guests.schemas import TripContext
from samo.modules.places.models import Place
from samo.modules.places.recommendation_events import learning_scores
from samo.modules.places.repository import (
    apply_filters,
    geography_point,
    invalid_cursor,
    latitude,
    longitude,
)
from samo.modules.places.schemas import PlaceFilters, PlacePage, PlaceSummary
from samo.modules.places.service import page, summarize
from samo.modules.places.travel_ranking import candidate_limit, rank_travel
from samo.modules.platform.catalog import DESTINATIONS_BY_ID
from samo.modules.platform.schemas import LanguageCode
from samo.modules.transport.router import Directions

router = APIRouter(tags=["places"])
INTEREST_CATEGORIES = {
    "architecture": ("landmark", "religious_site"),
    "history": ("museum", "landmark"),
    "local_food": ("restaurant", "market"),
    "shopping": ("market",),
}


class RecommendedPlace(PlaceSummary):
    reasons: list[str]


class RecommendationQuery(PlaceFilters):
    routing_profile: Literal["walking", "driving"] | None = None
    language: LanguageCode | None = None
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    radius_m: int = Field(default=2000, ge=1, le=20_000)
    consent_location: Literal["true"] | None = None

    @model_validator(mode="after")
    def validate_location(self) -> Self:
        if self.routing_profile is not None and self.lat is None:
            raise ValueError("Road ranking requires a consented origin.")
        if (self.lat is not None or self.lon is not None) and (
            self.lat is None or self.lon is None or self.consent_location != "true"
        ):
            raise ValueError("Provide both coordinates and consent_location=true.")
        return self


async def recommend(
    filters: RecommendationQuery, db: Database, guest: GuestSession
) -> PlacePage[RecommendedPlace]:
    context = TripContext.model_validate(guest.onboarding) if guest.onboarding else None
    destination = filters.destination_id or (
        context.starting_destination_id if context and filters.lat is None else None
    )
    if destination is not None and destination not in DESTINATIONS_BY_ID:
        raise ApiError(404, "destination_not_found", "The destination was not found.")
    language = filters.language or (context.language if context else "en")
    preferred = {
        category
        for interest in (context.interests if context else [])
        for category in INTEREST_CATEGORIES.get(interest.lower(), (interest.lower(),))
    }
    excluded = [value.lower() for value in context.excluded_place_categories] if context else []
    explicit = (
        case((Place.category.in_(sorted(preferred)), 20), else_=0) if preferred else literal(0)
    )
    learned = await learning_scores(db, guest.id) if guest.personalization_enabled else {}
    behavioral = case(learned, value=Place.category, else_=0) if learned else literal(0)
    reliable = case((Place.identity_source["data_status"].astext == "verified", 2), else_=0)
    affordable = (
        case(
            (
                (Place.currency == context.budget.currency)
                & (Place.price_max <= context.budget.amount),
                2,
            ),
            else_=0,
        )
        if context
        else literal(0)
    )
    score = -(explicit + behavioral + reliable + affordable)
    origin = (
        geography_point(filters.lat, filters.lon)
        if filters.lat is not None and filters.lon is not None
        else None
    )
    distance = func.ST_Distance(Place.location, origin) if origin is not None else literal(0.0)
    query = apply_filters(
        select(Place, latitude, longitude, score, distance),
        filters.model_copy(update={"destination_id": destination}),
    )
    if origin is not None:
        query = query.where(func.ST_DWithin(Place.location, origin, filters.radius_m))
    if excluded:
        query = query.where(Place.category.not_in(excluded))
    if context and context.dietary_preferences:
        # The current catalog cannot verify dietary suitability.
        query = query.where(Place.category != "restaurant")
    if filters.cursor is not None:
        cursor = (
            await db.execute(
                query.with_only_columns(score, distance).where(Place.id == filters.cursor)
            )
        ).one_or_none()
        if cursor is None:
            raise invalid_cursor()
        query = query.where(
            tuple_(score, distance, Place.id) > (cursor[0], cursor[1], filters.cursor)
        )
    rows = (
        await db.execute(query.order_by(score, distance, Place.id).limit(filters.limit + 1))
    ).all()
    return page(
        [
            RecommendedPlace(
                **summarize(place, lat, lon, language).model_dump(),
                reasons=(
                    (["matches_interest"] if place.category in preferred else [])
                    + (["matches_recent_activity"] if learned.get(place.category, 0) > 0 else [])
                    + (["near_shared_location"] if origin is not None else [])
                    + (["matches_dish"] if filters.dish else [])
                    + (["matches_destination"] if destination else [])
                ),
            )
            for place, lat, lon, _, _distance in rows
        ],
        filters.limit,
    )


@router.get("/recommendations", responses=problem_responses(400, 401, 404))
async def recommendations(
    filters: Annotated[RecommendationQuery, Query()],
    db: Database,
    guest: AuthenticatedGuest,
    directions: Directions,
) -> PlacePage[RecommendedPlace]:
    if filters.routing_profile:
        candidates = await recommend(
            filters.model_copy(update={"cursor": None, "limit": candidate_limit(directions)}),
            db,
            guest,
        )
        await db.rollback()
        return await rank_travel(candidates.items, filters, directions)
    return await recommend(filters, db, guest)
