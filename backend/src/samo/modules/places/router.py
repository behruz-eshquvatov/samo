from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.places import saved, service
from samo.modules.places.hours import VisitAvailability, availability_on
from samo.modules.places.schemas import (
    NearbyFilters,
    NearbyPlace,
    PlaceCategory,
    PlaceDetail,
    PlaceFilters,
    PlacePage,
    PlaceSummary,
    SavedPlaceItem,
    SavedPlacesPage,
    SavedPlacesQuery,
    SavePlace,
)
from samo.modules.places.travel_ranking import candidate_limit, rank_travel
from samo.modules.platform.schemas import LanguageCode
from samo.modules.transport.router import Directions

router = APIRouter(tags=["places"])


@router.get("/saved-places", responses=problem_responses(400, 401))
async def saved_places(
    filters: Annotated[SavedPlacesQuery, Query()], db: Database, guest: AuthenticatedGuest
) -> SavedPlacesPage:
    return await saved.list_saved_places(db, guest.id, filters)


@router.post(
    "/saved-places",
    status_code=201,
    responses={200: {"model": SavedPlaceItem}, **problem_responses(401, 404)},
)
async def save_place(
    payload: SavePlace,
    response: Response,
    db: Database,
    guest: AuthenticatedGuest,
    language: LanguageCode = "en",
) -> SavedPlaceItem:
    item, created = await saved.save_place(db, guest.id, payload.place_id, language)
    if not created:
        response.status_code = 200
    return item


@router.delete("/saved-places/{place_id}", status_code=204, responses=problem_responses(401))
async def remove_saved_place(place_id: UUID, db: Database, guest: AuthenticatedGuest) -> Response:
    await saved.remove_saved_place(db, guest.id, place_id)
    return Response(status_code=204)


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
    filters: Annotated[NearbyFilters, Query()],
    db: Database,
    _guest: AuthenticatedGuest,
    directions: Directions,
) -> PlacePage[NearbyPlace]:
    if filters.routing_profile:
        candidates = await service.nearby_places(
            db, filters.model_copy(update={"cursor": None, "limit": candidate_limit(directions)})
        )
        context = _guest.onboarding or {}
        excluded = context.get("excluded_place_categories", [])
        items = [p for p in candidates.items if p.category not in excluded]
        if context.get("dietary_preferences"):
            items = [p for p in items if p.category != "restaurant"]
        await db.rollback()
        return await rank_travel(items, filters, directions)
    return await service.nearby_places(db, filters)


@router.get("/places/{place_id}", responses=problem_responses(404))
async def place_details(place_id: UUID, db: Database, language: LanguageCode = "en") -> PlaceDetail:
    return await service.place_details(db, place_id, language)
