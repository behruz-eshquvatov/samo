from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.core.headers import IdempotencyKey
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.trips import service
from samo.modules.trips.schemas import TripCreate, TripDetail, TripList, TripListQuery, TripTimeline

router = APIRouter(prefix="/trips", tags=["trips"])


@router.post("", status_code=201, responses=problem_responses(401, 403, 404, 409, 410))
async def create_trip(
    payload: TripCreate,
    key: IdempotencyKey,
    response: Response,
    db: Database,
    guest: AuthenticatedGuest,
) -> TripDetail:
    trip = await service.save_trip(db, guest.id, key, payload)
    response.headers["Location"] = f"/api/v1/trips/{trip.trip_id}"
    return trip


@router.get("", responses=problem_responses(400, 401))
async def list_trips(
    filters: Annotated[TripListQuery, Query()], db: Database, guest: AuthenticatedGuest
) -> TripList:
    return await service.list_trips(db, guest.id, filters)


@router.get("/{trip_id}", responses=problem_responses(401, 404))
async def get_trip(trip_id: UUID, db: Database, guest: AuthenticatedGuest) -> TripDetail:
    return service.details(await service.get_trip(db, guest.id, trip_id))


@router.get("/{trip_id}/timeline", responses=problem_responses(401, 404))
async def get_timeline(trip_id: UUID, db: Database, guest: AuthenticatedGuest) -> TripTimeline:
    return service.timeline(await service.get_trip(db, guest.id, trip_id))
