from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import AwareDatetime, BaseModel, ConfigDict
from sqlalchemy import select

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.partners.models import PartnerOffer, PartnerVenue
from samo.modules.places.recommendations import RecommendationQuery, RecommendedPlace, recommend
from samo.modules.places.schemas import Source
from samo.modules.places.service import place_details
from samo.modules.platform.schemas import LanguageCode

router = APIRouter(prefix="/places", tags=["places"])


class MenuItem(BaseModel):
    dish: str
    source: Source


class PlaceMenu(BaseModel):
    place_id: UUID
    items: list[MenuItem]
    coverage: str


class PublicPlaceOffer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    title: str
    description: str
    discount_percent: int | None
    promo_code: str | None
    terms: str | None
    valid_from: AwareDatetime
    valid_through: AwareDatetime
    is_sponsored: bool
    sponsorship_disclosure: str | None


@router.get("/{place_id}/menu", responses=problem_responses(404))
async def place_menu(place_id: UUID, db: Database) -> PlaceMenu:
    place = await place_details(db, place_id, "en")
    return PlaceMenu(
        place_id=place_id,
        items=[MenuItem(dish=code, source=source) for code, source in sorted(place.dishes.items())],
        coverage="dish_tags_only" if place.dishes else "unknown",
    )


@router.get("/{place_id}/similar", responses=problem_responses(401, 404))
async def similar_places(
    place_id: UUID,
    db: Database,
    guest: AuthenticatedGuest,
    limit: Annotated[int, Query(ge=1, le=30)] = 10,
    language: LanguageCode | None = None,
) -> list[RecommendedPlace]:
    place = await place_details(db, place_id, "en")
    results = await recommend(
        RecommendationQuery(
            destination_id=place.destination_id,
            category=place.category,
            limit=limit + 1,
            language=language,
        ),
        db,
        guest,
    )
    return [item for item in results.items if item.place_id != place_id][:limit]


@router.get("/{place_id}/offers", responses=problem_responses(404))
async def place_offers(place_id: UUID, db: Database) -> list[PublicPlaceOffer]:
    await place_details(db, place_id, "en")
    query = (
        select(PartnerOffer)
        .join(PartnerVenue, PartnerVenue.id == PartnerOffer.venue_id)
        .where(
            PartnerVenue.place_id == place_id,
            PartnerOffer.status == "active",
        )
        .order_by(PartnerOffer.is_sponsored.desc(), PartnerOffer.created_at.desc())
    )
    offers = (await db.execute(query)).scalars().all()
    return [
        PublicPlaceOffer(
            id=o.id,
            title=o.title,
            description=o.description,
            discount_percent=o.discount_percent,
            promo_code=o.promo_code,
            terms=o.terms,
            valid_from=o.valid_from,
            valid_through=o.valid_through,
            is_sponsored=o.is_sponsored,
            sponsorship_disclosure=o.sponsorship_disclosure,
        )
        for o in offers
    ]
