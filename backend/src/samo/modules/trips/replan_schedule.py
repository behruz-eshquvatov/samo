from datetime import datetime, timedelta
from decimal import Decimal
from uuid import uuid4

from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.places.hours import LOCAL_TIME, availability_on, fits_published_hours
from samo.modules.places.service import place_details
from samo.modules.planning.generator import (
    ARRIVAL_BUFFER,
    estimate_budget,
    generate_options,
    valid_connections,
)
from samo.modules.planning.schemas import BudgetEstimate, PlanDay, PlanInput
from samo.modules.platform.catalog import DESTINATIONS_BY_ID
from samo.modules.transport.directions import DirectionsProvider
from samo.modules.transport.rail import TransportProvider
from samo.modules.transport.schemas import DirectionsQuery, TransportSearch
from samo.modules.trips.models import Trip
from samo.modules.trips.replan_schemas import (
    BudgetReplan,
    DayRevision,
    DelayReplan,
    DestinationReplan,
    DisruptionReplan,
    ExtensionReplan,
    PreferenceReplan,
    ReplanChange,
    ReplanInput,
    ReplanResult,
    TransportReplan,
)
from samo.modules.trips.schemas import TripDayView, TripStopView
from samo.modules.trips.service import day_view


def blocked(code: str) -> ReplanResult:
    return ReplanResult(conflicts=[code])


def planned_days(days: list[TripDayView]) -> list[PlanDay]:
    return [
        PlanDay(
            date=day.date,
            destination_id=day.destination_id,
            activities=[stop.place for stop in day.stops if stop.status != "skipped"],
            scheduled_visits=[stop.scheduled_visit for stop in day.stops if stop.scheduled_visit],
            overnight_stay=day.overnight_stay,
            arrival_transfer=day.arrival_transfer,
        )
        for day in days
    ]


def build_result(
    trip: Trip, before: list[TripDayView], after: list[TripDayView], plan: PlanInput
) -> ReplanResult:
    original = BudgetEstimate.model_validate(trip.budget)
    budget, warnings = estimate_budget(plan, planned_days(after))
    if budget is None:
        return ReplanResult(original_estimate=original, conflicts=warnings)
    old = {day.date: day for day in before}
    new = {day.date: day for day in after}
    changes = [
        DayRevision(original=old.get(date), proposed=new.get(date))
        for date in sorted(old.keys() | new.keys())
        if old.get(date) != new.get(date)
    ]
    return ReplanResult(
        day_revisions=changes,
        original_estimate=original,
        updated_estimate=budget,
        warnings=warnings,
        updated_input=plan,
    )


async def shift_visits(
    db: AsyncSession,
    trip: Trip,
    request: DelayReplan,
    directions: DirectionsProvider | None = None,
) -> ReplanResult:
    now = datetime.now(LOCAL_TIME)
    day = next(
        (item for item in trip.days if item.local_date == request.changes.affected_date), None
    )
    if day is None or day.local_date < now.date():
        return blocked("affected_date_unavailable")
    if day.id in request.locked_item_ids:
        return blocked("affected_day_locked")
    delay = timedelta(minutes=request.changes.delay_minutes)
    original = day_view(day)
    stops = []
    changes = []
    intervals = []
    for stop in original.stops:
        visit = stop.scheduled_visit
        if visit is None or stop.status == "skipped":
            stops.append(stop)
            continue
        if stop.status == "planned" and stop.stop_id not in request.locked_item_ids:
            place = await place_details(db, stop.place.place_id, "en")
            hours = availability_on(place.opening_hours, day.local_date)
            starts = max(visit.starts_at + delay, now + timedelta(minutes=15))
            ends = starts + (visit.ends_at - visit.starts_at)
            if not fits_published_hours(hours, starts, ends):
                return blocked("delayed_visit_outside_verified_hours")
            visit = visit.model_copy(
                update={
                    "starts_at": starts,
                    "ends_at": ends,
                    "hours_source": hours.source,
                    "entry_note": hours.entry_note,
                }
            )
            moved = stop.model_copy(update={"scheduled_visit": visit})
            changes.append(
                ReplanChange(
                    action="reschedule",
                    day_id=day.id,
                    date=day.local_date,
                    previous=stop,
                    proposed=moved,
                )
            )
            stop = moved
        intervals.append((visit.starts_at, visit.ends_at, stop.place.coordinates))
        stops.append(stop)
    intervals.sort(key=lambda item: item[0])
    if any(a[1] + ARRIVAL_BUFFER > b[0] for a, b in zip(intervals, intervals[1:], strict=False)):
        return blocked("visit_buffer_conflict")
    if not changes:
        return blocked("no_future_timed_visits")
    route_warnings = ["local_route_duration_unverified"]
    if directions is not None and "walking" in directions.modes() and len(intervals) > 1:
        try:
            for earlier, later in zip(intervals, intervals[1:], strict=False):
                origin, destination = earlier[2], later[2]
                route = await directions.route(
                    DirectionsQuery(
                        origin_lat=origin.lat,
                        origin_lon=origin.lon,
                        destination_lat=destination.lat,
                        destination_lon=destination.lon,
                    )
                )
                if earlier[1] + timedelta(seconds=route.duration_seconds) > later[0]:
                    return blocked("walking_route_does_not_fit")
            route_warnings = []
        except ApiError:
            return blocked("local_route_provider_unavailable")
    for next_day in trip.days:
        transfer = day_view(next_day).arrival_transfer
        if transfer and transfer.option:
            departure = transfer.option.legs[0].departure_at
            if (
                next_day.id != day.id
                and departure.astimezone(LOCAL_TIME).date() == day.local_date
                and (intervals[-1][1] + ARRIVAL_BUFFER > departure)
            ):
                return blocked("fixed_departure_conflict")
    return ReplanResult(
        changes=changes,
        day_revisions=[
            DayRevision(original=original, proposed=original.model_copy(update={"stops": stops}))
        ],
        original_estimate=trip.budget,
        updated_estimate=trip.budget,
        warnings=route_warnings
        + (
            ["untimed_visits_require_manual_review"]
            if any(stop.scheduled_visit is None and stop.status == "planned" for stop in stops)
            else []
        ),
    )


async def revise_transport(
    transport: TransportProvider,
    trip: Trip,
    request: TransportReplan | DisruptionReplan,
    plan: PlanInput,
    before: list[TripDayView],
) -> ReplanResult:
    now = datetime.now(LOCAL_TIME)
    after = []
    matched = False
    for day in before:
        transfer = day.arrival_transfer
        old = transfer.option if transfer else None
        disruption = isinstance(request, DisruptionReplan)
        affected = transfer and (
            (old and old.option_id == request.changes.option_id)
            if disruption
            else (
                day.date >= now.date()
                and (
                    old is None
                    or old.mode in plan.constraints.excluded_transport_modes
                    or (
                        plan.constraints.preferred_transport_modes
                        and old.mode not in plan.constraints.preferred_transport_modes
                    )
                )
            )
        )
        if not affected:
            after.append(day)
            continue
        matched = True
        if old and old.option_id in plan.confirmed_transport_option_ids:
            return blocked("confirmed_transport_requires_manual_action")
        if (
            old and old.option_id in request.locked_item_ids
        ) or day.day_id in request.locked_item_ids:
            return blocked("locked_transport_requires_manual_action")
        if old and old.legs[0].departure_at < now and not disruption:
            return blocked("departed_transport_requires_manual_action")
        assert transfer is not None
        result = await transport.search(
            TransportSearch(
                origin_id=transfer.origin_id,
                destination_id=transfer.destination_id,
                date=day.date,
                limit=100,
            )
        )
        visits = [stop.scheduled_visit for stop in day.stops if stop.scheduled_visit]
        cutoff = min((visit.starts_at for visit in visits), default=None)
        choices = [
            option
            for option in result.items
            if option.data_status != "illustrative"
            and option.mode not in plan.constraints.excluded_transport_modes
            and (not old or option.option_id != old.option_id)
            and option.legs[0].origin_id == transfer.origin_id
            and option.legs[-1].destination_id == transfer.destination_id
            and option.legs[0].departure_at > now
            and option.legs[0].departure_at.astimezone(LOCAL_TIME).date() == day.date
            and option.legs[-1].arrival_at.astimezone(LOCAL_TIME).date() == day.date
            and valid_connections(option)
            and (cutoff is None or option.legs[-1].arrival_at + ARRIVAL_BUFFER <= cutoff)
        ]
        if not choices:
            return blocked("no_transport_fits_existing_visits")
        chosen = min(
            choices,
            key=lambda option: (
                option.mode not in plan.constraints.preferred_transport_modes,
                option.legs[-1].arrival_at,
            ),
        )
        after.append(
            day.model_copy(
                update={"arrival_transfer": transfer.model_copy(update={"option": chosen})}
            )
        )
    if isinstance(request, DisruptionReplan) and not matched:
        return blocked("affected_transport_not_found")
    revision = build_result(trip, before, after, plan)
    if matched:
        revision.warnings.append("check_or_change_external_reservations_manually")
    return revision


async def revise_schedule(
    db: AsyncSession,
    transport: TransportProvider,
    trip: Trip,
    request: ReplanInput,
    directions: DirectionsProvider | None = None,
) -> ReplanResult:
    if isinstance(request, DelayReplan):
        return await shift_visits(db, trip, request, directions)
    before = [day_view(day) for day in trip.days]
    data = dict(trip.plan_input)
    constraints = dict(data.get("constraints", {}))
    stored_budget = {
        "amount": str(trip.budget_settings.amount),
        "currency": trip.budget_settings.currency,
    }
    data.update(budget=stored_budget)
    if isinstance(request, DestinationReplan):
        cities = request.changes.destination_ids
        if any(city not in DESTINATIONS_BY_ID for city in cities):
            return blocked("unknown_destination")
        data.update(start_city_id=cities[0], preferred_city_ids=cities[1:])
    elif isinstance(request, ExtensionReplan):
        data["end_date"] = request.changes.end_date
    elif isinstance(request, PreferenceReplan):
        constraints.update(request.changes.model_dump())
    elif isinstance(request, TransportReplan):
        constraints.update(request.changes.model_dump())
    elif isinstance(request, BudgetReplan):
        if trip.budget_settings.category_caps and (
            request.changes.budget.currency != trip.budget_settings.currency
            or any(
                request.changes.budget.amount < Decimal(cap)
                for cap in trip.budget_settings.category_caps.values()
            )
        ):
            return blocked("budget_category_caps_conflict")
        data["budget"] = request.changes.budget
        constraints["hard_budget_limit"] = request.changes.hard_limit
    data["constraints"] = constraints
    try:
        plan = PlanInput.model_validate(data)
    except ValidationError:
        return blocked("requested_changes_conflict_with_trip_constraints")
    if isinstance(request, (TransportReplan, DisruptionReplan)):
        return await revise_transport(transport, trip, request, plan, before)
    if isinstance(request, BudgetReplan):
        return build_result(trip, before, before, plan)
    # Regenerate only when all days are still flexible. Existing stays and transfers can
    # represent manually arranged commitments that Samo cannot modify.
    if request.locked_item_ids or any(
        day.date <= datetime.now(LOCAL_TIME).date()
        or any(stop.status != "planned" for stop in day.stops)
        for day in before
    ):
        return blocked("whole_trip_change_would_touch_fixed_days")
    plan = PlanInput.model_validate(
        {
            **plan.model_dump(),
            "constraints": {**plan.constraints.model_dump(), "require_verified_connections": True},
        }
    )
    result = await generate_options(
        db,
        transport,
        uuid4(),
        plan.model_copy(update={"option_count": 1}),
        release_transaction=False,
    )
    if not result.items:
        return ReplanResult(conflicts=result.warnings or ["no_feasible_revision"])
    old_days = {day.date: day for day in before}
    after = []
    for day in result.items[0].days:
        old = old_days.get(day.date)
        visits = {visit.place_id: visit for visit in day.scheduled_visits}
        after.append(
            TripDayView(
                day_id=old.day_id if old else uuid4(),
                date=day.date,
                destination_id=day.destination_id,
                stops=[
                    TripStopView(
                        stop_id=uuid4(),
                        position=index,
                        place=place,
                        status="planned",
                        status_changed_at=None,
                        scheduled_visit=visits.get(place.place_id),
                    )
                    for index, place in enumerate(day.activities, 1)
                ],
                overnight_stay=day.overnight_stay,
                arrival_transfer=day.arrival_transfer,
            )
        )
    revision = build_result(trip, before, after, plan)
    revision.warnings.append("check_or_change_external_reservations_manually")
    return revision
