from datetime import datetime
from decimal import Decimal
from uuid import UUID, uuid4

from fastapi import APIRouter, Query, Response
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import delete

from samo.core.db import Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.places.hours import LOCAL_TIME, availability_on
from samo.modules.places.service import place_details
from samo.modules.planning.generator import estimate_budget
from samo.modules.planning.models import PlanRequest
from samo.modules.planning.schemas import PlanInput
from samo.modules.trips import service
from samo.modules.trips.budget import summarize_budget
from samo.modules.trips.models import Trip, TripStop, TripStopRemoval
from samo.modules.trips.replan_schedule import planned_days, shift_visits
from samo.modules.trips.replan_schemas import DelayReplan, ReplanPreview
from samo.modules.trips.schemas import CurrencyTotal, TripBudgetSummary, TripDetail

router = APIRouter(prefix="/trips", tags=["trips"])
ERRORS = problem_responses(401, 404, 409)


class TripVersion(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_trip_version: int = Field(strict=True, ge=1)


class StopCreate(TripVersion):
    day_id: UUID
    place_id: UUID


class TripCompletion(TripVersion):
    feedback: str | None = Field(default=None, min_length=1, max_length=500)


class TripEndSummary(BaseModel):
    trip_id: UUID
    version: int
    completed_at: AwareDatetime | None
    planned: int
    completed: int
    skipped: int
    actual_totals: list[CurrencyTotal]
    distance_m: int | None = None
    feedback: str | None = None


class BudgetForecast(BaseModel):
    budget: TripBudgetSummary
    projected_totals: list[CurrencyTotal]
    projected_over_limit: Decimal
    warnings: list[str]


async def lock_trip(db: Database, guest_id: UUID, trip_id: UUID, version: int) -> Trip:
    trip = await service.get_trip_for_update(db, guest_id, trip_id)
    service.check_version(trip, version)
    return await service.get_trip(db, guest_id, trip_id)


async def update_plan_cost(db: Database, trip: Trip) -> TripDetail:
    plan = PlanInput.model_validate(trip.plan_input).model_copy(
        update={"budget": service.read_settings(trip.budget_settings).limit}
    )
    estimate, warnings = estimate_budget(
        plan, planned_days([service.day_view(day) for day in trip.days])
    )
    if estimate is None:
        raise ApiError(409, "stop_change_budget_conflict", ", ".join(warnings))
    trip.budget = estimate.model_dump(mode="json")
    trip.warnings = list(dict.fromkeys([*trip.warnings, *warnings]))
    service.mark_updated(trip)
    result = service.details(trip)
    await db.commit()
    return result


@router.delete("/{trip_id}", status_code=204, responses=ERRORS)
async def delete_trip(
    trip_id: UUID,
    db: Database,
    guest: AuthenticatedGuest,
    expected_trip_version: int = Query(ge=1),
) -> Response:
    trip = await service.get_trip_for_update(db, guest.id, trip_id)
    service.check_version(trip, expected_trip_version)
    await db.execute(
        delete(PlanRequest).where(
            PlanRequest.guest_id == guest.id,
            PlanRequest.kind == "replan",
            PlanRequest.payload["trip_id"].astext == str(trip_id),
        )
    )
    await db.delete(trip)
    await db.commit()
    return Response(status_code=204)


@router.post("/{trip_id}/delay-reports", responses=ERRORS)
async def assess_delay(
    trip_id: UUID,
    request: DelayReplan,
    db: Database,
    guest: AuthenticatedGuest,
) -> ReplanPreview:
    trip = await service.get_trip(db, guest.id, trip_id)
    service.check_version(trip, request.base_trip_version)
    service.require_open_trip(trip)
    return await shift_visits(db, trip, request)


@router.post("/{trip_id}/stops", status_code=201, responses=ERRORS)
async def add_stop(
    trip_id: UUID, payload: StopCreate, db: Database, guest: AuthenticatedGuest
) -> TripDetail:
    trip = await lock_trip(db, guest.id, trip_id, payload.expected_trip_version)
    service.require_open_trip(trip)
    day = next((item for item in trip.days if item.id == payload.day_id), None)
    if day is None:
        raise ApiError(404, "trip_day_not_found", "The trip day was not found.")
    place = await place_details(db, payload.place_id, "en")
    plan = PlanInput.model_validate(trip.plan_input)
    if (
        day.local_date < datetime.now(LOCAL_TIME).date()
        or place.destination_id != day.destination_id
    ):
        raise ApiError(
            409, "stop_day_ineligible", "Choose a current or future day in the same city."
        )
    if (
        place.category in plan.constraints.excluded_place_categories
        or availability_on(place.opening_hours, day.local_date).status == "published_closed"
    ):
        raise ApiError(409, "stop_place_ineligible", "The place is excluded or closed on this day.")
    if any(stop.place["place_id"] == str(payload.place_id) for stop in day.stops):
        raise ApiError(409, "duplicate_trip_stop", "This place is already on this day.")
    if len(day.stops) >= 12:
        raise ApiError(
            409, "too_many_trip_stops", "This day already has the maximum number of stops."
        )
    day.stops.append(
        TripStop(
            id=uuid4(),
            position=max((stop.position for stop in day.stops), default=0) + 1,
            place=place.model_dump(mode="json"),
            status="planned",
        )
    )
    trip.warnings = [*trip.warnings, "manual_stop_time_unverified"]
    return await update_plan_cost(db, trip)


@router.delete("/{trip_id}/stops/{stop_id}", responses=ERRORS)
async def remove_stop(
    trip_id: UUID,
    stop_id: UUID,
    db: Database,
    guest: AuthenticatedGuest,
    expected_trip_version: int = Query(ge=1),
) -> TripDetail:
    trip = await lock_trip(db, guest.id, trip_id, expected_trip_version)
    service.require_open_trip(trip)
    for day in trip.days:
        stop = next((item for item in day.stops if item.id == stop_id), None)
        if stop is not None:
            break
    else:
        raise ApiError(404, "trip_stop_not_found", "The stop was not found on this trip.")
    plan = PlanInput.model_validate(trip.plan_input)
    if (
        stop.status == "completed"
        or day.local_date < datetime.now(LOCAL_TIME).date()
        or (UUID(stop.place["place_id"]) in plan.must_visit_place_ids)
    ):
        raise ApiError(409, "trip_stop_fixed", "Completed, required, and past stops are preserved.")
    db.add(
        TripStopRemoval(
            trip_id=trip.id,
            stop_id=stop.id,
            trip_version=trip.version + 1,
            snapshot={
                "day_id": str(day.id),
                "stop": service.stop_view(stop).model_dump(mode="json"),
            },
        )
    )
    day.stops.remove(stop)
    return await update_plan_cost(db, trip)


async def summarize_end(db: Database, trip: Trip) -> TripEndSummary:
    if trip.completion:
        return TripEndSummary.model_validate(trip.completion)
    statuses = [stop.status for day in trip.days for stop in day.stops]
    budget = await summarize_budget(db, trip)
    return TripEndSummary(
        trip_id=trip.id,
        version=trip.version,
        completed_at=None,
        planned=statuses.count("planned"),
        completed=statuses.count("completed"),
        skipped=statuses.count("skipped"),
        actual_totals=budget.actual_totals,
    )


@router.post("/{trip_id}/complete", responses=ERRORS)
async def complete_trip(
    trip_id: UUID, payload: TripCompletion, db: Database, guest: AuthenticatedGuest
) -> TripEndSummary:
    trip = await service.get_trip_for_update(db, guest.id, trip_id)
    if trip.completion:
        return TripEndSummary.model_validate(trip.completion)
    service.check_version(trip, payload.expected_trip_version)
    trip = await service.get_trip(db, guest.id, trip_id)
    result = await summarize_end(db, trip)
    result.completed_at = service.mark_updated(trip)
    result.version = trip.version
    result.feedback = payload.feedback
    trip.completion = result.model_dump(mode="json")
    await db.commit()
    return result


@router.get("/{trip_id}/summary", responses=ERRORS)
async def trip_summary(trip_id: UUID, db: Database, guest: AuthenticatedGuest) -> TripEndSummary:
    return await summarize_end(db, await service.get_trip(db, guest.id, trip_id))


@router.get("/{trip_id}/budget/forecast", responses=ERRORS)
async def forecast_budget(trip_id: UUID, db: Database, guest: AuthenticatedGuest) -> BudgetForecast:
    budget = await summarize_budget(db, await service.get_trip(db, guest.id, trip_id))
    projected: dict[str, Decimal] = {}
    for category in budget.categories:
        expected = {item.currency: item.amount for item in category.estimated_totals}
        actual = {item.currency: item.amount for item in category.actual_totals}
        for currency in expected.keys() | actual.keys():
            amount = max(expected.get(currency, Decimal(0)), actual.get(currency, Decimal(0)))
            projected[currency] = projected.get(currency, Decimal(0)) + amount
    return BudgetForecast(
        budget=budget,
        projected_totals=[
            CurrencyTotal(currency=code, amount=value) for code, value in sorted(projected.items())
        ],
        projected_over_limit=max(
            Decimal(0), projected.get(budget.limit.currency, Decimal(0)) - budget.limit.amount
        ),
        warnings=[
            *budget.warnings,
            "forecast_uses_greater_of_planned_or_actual_per_category",
            "unpriced_items_and_exchange_rates_not_included",
        ],
    )
