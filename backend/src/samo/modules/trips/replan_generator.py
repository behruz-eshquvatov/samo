from datetime import datetime
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from samo.modules.places.hours import availability_on, fits_published_hours
from samo.modules.places.schemas import PlaceFilters, PlaceSummary
from samo.modules.places.service import browse_places
from samo.modules.planning.schemas import PlanInput
from samo.modules.transport.directions import DirectionsProvider
from samo.modules.transport.rail import TransportProvider
from samo.modules.trips.replan_schedule import build_result, revise_schedule
from samo.modules.trips.replan_schemas import (
    ReplanChange,
    ReplanJobInput,
    ReplanPreview,
    SkippedReplan,
)
from samo.modules.trips.schemas import TripStopView
from samo.modules.trips.service import day_view, get_trip, stop_view

UZBEKISTAN_TIME = ZoneInfo("Asia/Tashkent")


async def _generate_replan(
    db: AsyncSession,
    guest_id: UUID,
    job: ReplanJobInput,
    transport: TransportProvider,
    directions: DirectionsProvider | None = None,
) -> ReplanPreview:
    trip = await get_trip(db, guest_id, job.trip_id)
    # Detach the fully eager-loaded read snapshot before any external calls.
    db.expunge_all()
    await db.rollback()
    request = job.request
    if trip.version != request.base_trip_version:
        return ReplanPreview(warnings=["trip_version_changed"])
    if not isinstance(request, SkippedReplan):
        return await revise_schedule(db, transport, trip, request, directions)

    plan = PlanInput.model_validate(trip.plan_input)
    all_stops = {stop.id for day in trip.days for stop in day.stops}
    selected = set(request.stop_ids)
    if selected - all_stops:
        return ReplanPreview(warnings=["stop_selection_not_found"])

    used_places = {UUID(stop.place["place_id"]) for day in trip.days for stop in day.stops}
    required = set(plan.must_visit_place_ids)
    locked = set(request.locked_item_ids)
    now = datetime.now(UZBEKISTAN_TIME)
    today = now.date()
    changes = []
    unhandled = []
    catalog: dict[UUID, list[PlaceSummary]] = {}
    for day in trip.days:
        for stop in day.stops:
            if selected and stop.id not in selected:
                continue
            if stop.status != "skipped":
                if selected:
                    unhandled.append(stop.id)
                continue
            original = stop_view(stop)
            if (
                day.local_date < today
                or {day.id, stop.id} & locked
                or original.place.place_id in required
            ):
                unhandled.append(stop.id)
                continue
            if day.destination_id not in catalog:
                page = await browse_places(
                    db, PlaceFilters(destination_id=day.destination_id, limit=100)
                )
                catalog[day.destination_id] = [
                    place
                    for place in page.items
                    if place.category not in plan.constraints.excluded_place_categories
                ]
            replacement = None
            visit = None
            for place in catalog[day.destination_id]:
                if place.place_id in used_places:
                    continue
                hours = availability_on(place.opening_hours, day.local_date)
                if hours.status == "published_closed":
                    continue
                if original.scheduled_visit is not None:
                    existing = original.scheduled_visit
                    if existing.starts_at <= now or not fits_published_hours(
                        hours, existing.starts_at, existing.ends_at
                    ):
                        continue
                    visit = existing.model_copy(
                        update={
                            "place_id": place.place_id,
                            "hours_source": hours.source,
                            "entry_note": hours.entry_note,
                            "travel_duration_s": None,
                            "travel_distance_m": None,
                            "travel_time_status": "unknown",
                        }
                    )
                replacement = place
                break
            if replacement is None:
                unhandled.append(stop.id)
                continue
            used_places.add(replacement.place_id)
            changes.append(
                ReplanChange(
                    day_id=day.id,
                    date=day.local_date,
                    previous=original,
                    proposed=TripStopView(
                        stop_id=uuid4(),
                        position=stop.position,
                        place=replacement,
                        status="planned",
                        status_changed_at=None,
                        scheduled_visit=visit,
                    ),
                )
            )

    warnings = []
    if changes:
        warnings.append("replacement_routes_hours_and_costs_unverified")
    if unhandled:
        warnings.append("some_stops_could_not_be_replaced")
    if not changes and not unhandled:
        warnings.append("no_skipped_stops")
    if not changes:
        return ReplanPreview(warnings=warnings, unhandled_stop_ids=unhandled)
    before = [day_view(day) for day in trip.days]
    replacements = {change.previous.stop_id: change.proposed for change in changes}
    after = [
        day.model_copy(
            update={"stops": [replacements.get(stop.stop_id, stop) for stop in day.stops]}
        )
        for day in before
    ]
    budget = trip.budget_settings
    plan = PlanInput.model_validate(
        {**plan.model_dump(), "budget": {"amount": budget.amount, "currency": budget.currency}}
    )
    result = build_result(trip, before, after, plan)
    # Preserve legacy stop replacement validation and keep the new comparison in the response.
    result.updated_input = None
    result.changes = changes
    result.unhandled_stop_ids = unhandled
    result.warnings.extend(warnings)
    return result


async def generate_replan(db, guest_id, job, transport, directions=None):
    from samo.modules.trips.routing_validation import validate_revision_routes

    result = await _generate_replan(db, guest_id, job, transport, directions)
    if result.conflicts or not result.day_revisions:
        return result
    trip = await get_trip(db, guest_id, job.trip_id)
    plan = PlanInput.model_validate(trip.plan_input)
    before = [day_view(day) for day in trip.days]
    if trip.version != job.request.base_trip_version:
        result.conflicts.append("trip_version_changed")
    await db.rollback()
    await validate_revision_routes(result, before, plan, directions, job.request)
    return result
