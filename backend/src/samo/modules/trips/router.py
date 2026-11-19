from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Request, Response

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.core.headers import IdempotencyKey
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.transport.router import Intercity
from samo.modules.trips import expenses, replan, service
from samo.modules.trips.briefing import TripBriefing, get_briefing
from samo.modules.trips.budget import summarize_budget
from samo.modules.trips.replan_schemas import (
    AppliedReplan,
    ReplanApply,
    ReplanInput,
    ReplanProgress,
)
from samo.modules.trips.schemas import (
    ExpenseCreate,
    ExpenseList,
    ExpensePatch,
    ExpenseView,
    StopProgressPatch,
    StopProgressResult,
    TripBudgetSummary,
    TripBudgetUpdate,
    TripCreate,
    TripDetail,
    TripList,
    TripListQuery,
    TripMetadataPatch,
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
    transport: Intercity,
) -> TripDetail:
    trip = await service.save_trip(db, guest.id, key, payload, transport)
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


@router.patch("/{trip_id}", responses=problem_responses(401, 404, 409))
async def patch_trip_metadata(
    trip_id: UUID, payload: TripMetadataPatch, db: Database, guest: AuthenticatedGuest
) -> TripDetail:
    return await service.update_trip_metadata(db, guest.id, trip_id, payload)


@router.get("/{trip_id}/timeline", responses=problem_responses(401, 404))
async def get_timeline(trip_id: UUID, db: Database, guest: AuthenticatedGuest) -> TripTimeline:
    return service.timeline(await service.get_trip(db, guest.id, trip_id))


@router.get("/{trip_id}/briefing", responses=problem_responses(401, 404))
async def trip_briefing(
    trip_id: UUID,
    db: Database,
    guest: AuthenticatedGuest,
    on_date: Annotated[date | None, Query(alias="date")] = None,
) -> TripBriefing:
    return await get_briefing(db, guest.id, trip_id, on_date)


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
    return await summarize_budget(db, await service.get_trip(db, guest.id, trip_id))


@router.put("/{trip_id}/budget", responses=problem_responses(401, 404, 409))
async def put_budget(
    trip_id: UUID, payload: TripBudgetUpdate, db: Database, guest: AuthenticatedGuest
) -> TripBudgetSummary:
    return await service.update_budget(db, guest.id, trip_id, payload)


@router.get("/{trip_id}/expenses", responses=problem_responses(400, 401, 404))
async def list_expenses(
    trip_id: UUID,
    filters: Annotated[TripListQuery, Query()],
    db: Database,
    guest: AuthenticatedGuest,
) -> ExpenseList:
    return await expenses.list_expenses(db, guest.id, trip_id, filters)


@router.post("/{trip_id}/expenses", status_code=201, responses=problem_responses(401, 404, 409))
async def create_expense(
    trip_id: UUID,
    payload: ExpenseCreate,
    key: IdempotencyKey,
    db: Database,
    guest: AuthenticatedGuest,
) -> ExpenseView:
    return await expenses.create_expense(db, guest.id, trip_id, key, payload)


@router.patch("/{trip_id}/expenses/{expense_id}", responses=problem_responses(401, 404, 409))
async def patch_expense(
    trip_id: UUID, expense_id: UUID, payload: ExpensePatch, db: Database, guest: AuthenticatedGuest
) -> ExpenseView:
    return await expenses.update_expense(db, guest.id, trip_id, expense_id, payload)


@router.delete(
    "/{trip_id}/expenses/{expense_id}", status_code=204, responses=problem_responses(401, 404, 409)
)
async def delete_expense(
    trip_id: UUID,
    expense_id: UUID,
    expected_version: Annotated[int, Query(ge=1)],
    db: Database,
    guest: AuthenticatedGuest,
) -> Response:
    await expenses.delete_expense(db, guest.id, trip_id, expense_id, expected_version)
    return Response(status_code=204)


@router.post("/{trip_id}/replans", status_code=202, responses=problem_responses(401, 404, 409))
async def create_replan(
    trip_id: UUID,
    payload: ReplanInput,
    key: IdempotencyKey,
    request: Request,
    response: Response,
    db: Database,
    guest: AuthenticatedGuest,
) -> ReplanProgress:
    result = await replan.create_replan(
        db, guest, trip_id, key, payload, request.app.state.settings.plan_request_ttl_seconds
    )
    response.headers["Location"] = result.poll_url
    return result


@router.get("/{trip_id}/replans/{replan_id}", responses=problem_responses(401, 404))
async def get_replan(
    trip_id: UUID, replan_id: UUID, db: Database, guest: AuthenticatedGuest
) -> ReplanProgress:
    return await replan.get_replan(db, guest.id, trip_id, replan_id)


@router.post(
    "/{trip_id}/replans/{replan_id}/apply", responses=problem_responses(401, 404, 409, 410)
)
async def apply_replan(
    trip_id: UUID,
    replan_id: UUID,
    payload: ReplanApply,
    key: IdempotencyKey,
    db: Database,
    guest: AuthenticatedGuest,
) -> AppliedReplan:
    return await replan.apply_replan(db, guest.id, trip_id, replan_id, key, payload)
