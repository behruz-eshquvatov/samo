from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.core.headers import IdempotencyKey
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.trips import service
from samo.modules.trips.budget import summarize_budget
from samo.modules.trips.schemas import (
    StopProgressPatch,
    StopProgressResult,
    TripBudgetSummary,
    TripBudgetUpdate,
    TripCreate,
    TripDetail,
    TripList,
    TripListQuery,
    TripTimeline,
)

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


@router.patch("/{trip_id}/stops/{stop_id}", responses=problem_responses(401, 404, 409))
async def update_stop(
    trip_id: UUID,
    stop_id: UUID,
    payload: StopProgressPatch,
    db: Database,
    guest: AuthenticatedGuest,
) -> StopProgressResult:
    return await service.update_stop_progress(db, guest.id, trip_id, stop_id, payload)


@router.get("/{trip_id}/budget", responses=problem_responses(401, 404))
async def get_budget(trip_id: UUID, db: Database, guest: AuthenticatedGuest) -> TripBudgetSummary:
    return summarize_budget(await service.get_trip(db, guest.id, trip_id))


@router.put("/{trip_id}/budget", responses=problem_responses(401, 404, 409))
async def put_budget(
    trip_id: UUID, payload: TripBudgetUpdate, db: Database, guest: AuthenticatedGuest
) -> TripBudgetSummary:
    return await service.update_budget(db, guest.id, trip_id, payload)
