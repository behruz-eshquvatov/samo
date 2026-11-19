from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.places import service
from samo.modules.places.hours import VisitAvailability, availability_on
from samo.modules.places.schemas import (
    NearbyFilters,
    NearbyPlace,
    PlaceCategory,
    PlaceDetail,
    PlaceFilters,
    PlacePage,
    PlaceSummary,
)
from samo.modules.platform.schemas import LanguageCode

router = APIRouter(tags=["places"])


@router.get("/places/{place_id}/hours", responses=problem_responses(404))
async def get_hours(place_id: UUID, date: date, db: Database) -> VisitAvailability:
    place = await service.place_details(db, place_id, "en")
    return availability_on(place.opening_hours, date)


@router.get("/place-categories")
async def place_categories() -> list[PlaceCategory]:
    return list(service.PLACE_CATEGORIES)


@router.get("/places", responses=problem_responses(400))
async def browse_places(
    filters: Annotated[PlaceFilters, Query()], db: Database
) -> PlacePage[PlaceSummary]:
    return await service.browse_places(db, filters)


@router.get("/places/nearby", responses=problem_responses(400, 401))
async def nearby_places(
    filters: Annotated[NearbyFilters, Query()], db: Database, _guest: AuthenticatedGuest
) -> PlacePage[NearbyPlace]:
    return await service.nearby_places(db, filters)


@router.get("/places/{place_id}", responses=problem_responses(404))
async def place_details(place_id: UUID, db: Database, language: LanguageCode = "en") -> PlaceDetail:
    return await service.place_details(db, place_id, language)
