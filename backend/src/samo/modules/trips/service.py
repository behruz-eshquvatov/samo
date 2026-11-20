import hashlib
import json
from datetime import UTC, datetime
from secrets import compare_digest
from uuid import UUID, uuid4

from sqlalchemy import select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from samo.core.errors import ApiError
from samo.modules.places.hours import availability_on, fits_published_hours
from samo.modules.places.service import place_details
from samo.modules.planning import service as planning
from samo.modules.transport.rail import TransportProvider
from samo.modules.trips.budget import CENT, read_settings, summarize_budget
from samo.modules.trips.models import Trip, TripBudget, TripDay, TripStop
from samo.modules.trips.schemas import (
    StopProgressPatch,
    StopProgressResult,
    TripBudgetSettings,
    TripBudgetSummary,
    TripBudgetUpdate,
    TripCreate,
    TripDayView,
    TripDetail,
    TripList,
    TripListQuery,
    TripMetadataPatch,
    TripStopView,
    TripSummary,
    TripTimeline,
)

LOAD_TRIP = (
    joinedload(Trip.days).joinedload(TripDay.stops),
    joinedload(Trip.budget_settings, innerjoin=True),
)


def summarize(trip: Trip) -> TripSummary:
    return TripSummary(
        trip_id=trip.id,
        title=trip.title,
        version=trip.version,
        start_date=trip.start_date,
        end_date=trip.end_date,
        created_at=trip.created_at.astimezone(UTC),
        updated_at=trip.updated_at.astimezone(UTC),
        feasibility_status=trip.feasibility_status,
    )


def stop_view(stop: TripStop) -> TripStopView:
    return TripStopView(
        stop_id=stop.id,
        position=stop.position,
        place=stop.place,
        status=stop.status,
        scheduled_visit=stop.scheduled_visit,
        status_changed_at=stop.status_changed_at.astimezone(UTC)
        if stop.status_changed_at is not None
        else None,
    )


def day_view(day: TripDay) -> TripDayView:
    return TripDayView(
        day_id=day.id,
        date=day.local_date,
        destination_id=day.destination_id,
        stops=[stop_view(stop) for stop in day.stops],
        overnight_stay=day.overnight_stay,
        arrival_transfer=day.arrival_transfer,
    )


def timeline(trip: Trip) -> TripTimeline:
    return TripTimeline(
        **summarize(trip).model_dump(),
        days=[day_view(day) for day in trip.days],
    )


def details(trip: Trip) -> TripDetail:
    return TripDetail(
        **timeline(trip).model_dump(),
        note=trip.note,
        plan_request_id=trip.plan_request_id,
        option_id=trip.option_id,
        plan_input=trip.plan_input,
        budget=trip.budget,
        budget_settings=read_settings(trip.budget_settings),
        warnings=trip.warnings,
        accepted_warnings=trip.accepted_warnings,
    )


async def list_trips(db: AsyncSession, guest_id: UUID, filters: TripListQuery) -> TripList:
    query = select(Trip).where(Trip.guest_id == guest_id)
    if filters.cursor is not None:
        cursor_query = query.with_only_columns(Trip.created_at).where(Trip.id == filters.cursor)
        cursor_date = await db.scalar(cursor_query)
        if cursor_date is None:
            raise ApiError(400, "invalid_cursor", "Use a cursor from your trip list.")
        query = query.where(tuple_(Trip.created_at, Trip.id) < (cursor_date, filters.cursor))

    query = query.order_by(Trip.created_at.desc(), Trip.id.desc()).limit(filters.limit + 1)
    trips = (await db.scalars(query)).all()
    return TripList(
        items=[summarize(trip) for trip in trips[: filters.limit]],
        next_cursor=trips[filters.limit - 1].id if len(trips) > filters.limit else None,
    )


async def get_trip(db: AsyncSession, guest_id: UUID, trip_id: UUID) -> Trip:
    result = await db.execute(
        select(Trip).where(Trip.guest_id == guest_id, Trip.id == trip_id).options(*LOAD_TRIP)
    )
    trip = result.unique().scalar_one_or_none()
    if trip is None:
        raise ApiError(404, "trip_not_found", "The trip was not found.")
    return trip


async def get_trip_for_update(db: AsyncSession, guest_id: UUID, trip_id: UUID) -> Trip:
    trip = await db.scalar(
        select(Trip)
        .where(Trip.guest_id == guest_id, Trip.id == trip_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if trip is None:
        raise ApiError(404, "trip_not_found", "The trip was not found.")
    return trip


def check_version(trip: Trip, expected: int) -> None:
    if trip.version != expected:
        raise ApiError(
            409, "trip_version_conflict", "Reload the trip and retry with its current version."
        )


def require_open_trip(trip: Trip) -> None:
    if trip.completion is not None:
        raise ApiError(409, "trip_completed", "The itinerary is already complete.")


def mark_updated(trip: Trip) -> datetime:
    now = datetime.now(UTC)
    trip.updated_at = now
    trip.version += 1
    return now


async def update_trip_metadata(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, payload: TripMetadataPatch
) -> TripDetail:
    trip = await get_trip_for_update(db, guest_id, trip_id)
    check_version(trip, payload.expected_trip_version)
    title = payload.title if "title" in payload.model_fields_set else trip.title
    note = payload.note if "note" in payload.model_fields_set else trip.note
    if (trip.title, trip.note) != (title, note):
        trip.title = title
        trip.note = note
        mark_updated(trip)
    response = details(await get_trip(db, guest_id, trip_id))
    await db.commit()
    return response


async def update_stop_progress(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, stop_id: UUID, payload: StopProgressPatch
) -> StopProgressResult:
    trip = await get_trip_for_update(db, guest_id, trip_id)
    require_open_trip(trip)
    stop = await db.scalar(
        select(TripStop)
        .join(TripDay, TripStop.day_id == TripDay.id)
        .where(TripDay.trip_id == trip.id, TripStop.id == stop_id)
    )
    if stop is None:
        raise ApiError(404, "trip_stop_not_found", "The stop was not found on this trip.")
    check_version(trip, payload.expected_trip_version)

    if stop.status != payload.status:
        stop.status = payload.status
        stop.status_changed_at = mark_updated(trip)

    response = StopProgressResult(
        trip_id=trip.id,
        version=trip.version,
        updated_at=trip.updated_at.astimezone(UTC),
        stop=stop_view(stop),
    )
    await db.commit()
    return response


async def update_budget(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, payload: TripBudgetUpdate
) -> TripBudgetSummary:
    trip = await get_trip_for_update(db, guest_id, trip_id)
    check_version(trip, payload.expected_trip_version)
    trip = await get_trip(db, guest_id, trip_id)
    budget = trip.budget_settings
    requested = TripBudgetSettings(limit=payload.limit, category_caps=payload.category_caps)
    if read_settings(budget) != requested:
        budget.amount = requested.limit.amount.quantize(CENT)
        budget.currency = requested.limit.currency
        budget.category_caps = {
            category: str(amount.quantize(CENT))
            for category, amount in requested.category_caps.items()
        }
        mark_updated(trip)
    response = await summarize_budget(db, trip)
    await db.commit()
    return response


async def save_trip(
    db: AsyncSession, guest_id: UUID, key: str, payload: TripCreate, transport: TransportProvider
) -> TripDetail:
    accepted = sorted(set(payload.accepted_warnings))
    normalized = payload.model_dump(mode="json")
    normalized["accepted_warnings"] = accepted
    fingerprint = hashlib.sha256(
        json.dumps(normalized, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()

    # Guest authentication locks the owner's row for POST, serializing saves for this guest.
    owned_trips = select(Trip).where(Trip.guest_id == guest_id)
    result = await db.execute(owned_trips.where(Trip.idempotency_key == key).options(*LOAD_TRIP))
    existing = result.unique().scalar_one_or_none()
    if existing is not None:
        if not compare_digest(existing.request_fingerprint, fingerprint):
            raise ApiError(
                409, "idempotency_conflict", "Use a different key for a changed request."
            )
        return details(existing)

    job = await planning.get_request(db, guest_id, payload.plan_request_id)
    options = planning.get_options(job)
    option = next((item for item in options.items if item.option_id == payload.option_id), None)
    if option is None:
        raise ApiError(404, "plan_option_not_found", "The plan option was not found.")
    if not compare_digest(option.preview_token, payload.preview_token):
        raise ApiError(
            403, "invalid_preview_token", "The preview token does not match this option."
        )
    if not set(accepted).issubset(option.warnings):
        raise ApiError(422, "unknown_plan_warning", "Use warning codes from this preview.")

    already_saved = await db.scalar(
        owned_trips.with_only_columns(Trip.id).where(
            Trip.plan_request_id == job.id, Trip.option_id == option.option_id
        )
    )
    if already_saved is not None:
        raise ApiError(409, "plan_option_already_saved", "This option is already saved as a trip.")

    days = []
    for day in option.days:
        transfer = day.arrival_transfer.option if day.arrival_transfer else None
        if transfer is not None and transfer.data_status != "illustrative":
            current = await transport.get_option(transfer.option_id)
            if (
                current is None
                or current.legs != transfer.legs
                or transfer.legs[0].departure_at <= datetime.now(UTC)
            ):
                raise ApiError(
                    409, "plan_timetable_changed", "Transport changed. Request a new plan."
                )
        for visit in day.scheduled_visits:
            if visit.starts_at <= datetime.now(UTC):
                raise ApiError(
                    409, "plan_visit_time_passed", "A visit time passed. Request a new plan."
                )
            place = await place_details(db, visit.place_id, "en")
            hours = availability_on(place.opening_hours, day.date)
            if not fits_published_hours(hours, visit.starts_at, visit.ends_at):
                raise ApiError(
                    409, "plan_hours_changed", "Opening hours changed. Request a new plan."
                )
        visits = {visit.place_id: visit.model_dump(mode="json") for visit in day.scheduled_visits}
        days.append(
            TripDay(
                id=uuid4(),
                local_date=day.date,
                destination_id=day.destination_id,
                overnight_stay=day.overnight_stay.model_dump(mode="json")
                if day.overnight_stay
                else None,
                arrival_transfer=day.arrival_transfer.model_dump(mode="json")
                if day.arrival_transfer
                else None,
                stops=[
                    TripStop(
                        id=uuid4(),
                        position=position,
                        place=place.model_dump(mode="json"),
                        status="planned",
                        scheduled_visit=visits.get(place.place_id),
                    )
                    for position, place in enumerate(day.activities, start=1)
                ],
            )
        )
    now = datetime.now(UTC)
    trip = Trip(
        id=uuid4(),
        guest_id=guest_id,
        plan_request_id=job.id,
        option_id=option.option_id,
        idempotency_key=key,
        request_fingerprint=fingerprint,
        plan_input=job.payload,
        version=1,
        start_date=days[0].local_date,
        end_date=days[-1].local_date,
        created_at=now,
        updated_at=now,
        feasibility_status=option.feasibility_status,
        budget=option.budget.model_dump(mode="json"),
        budget_settings=TripBudget(
            amount=option.budget.requested.amount,
            currency=option.budget.requested.currency,
            category_caps={},
        ),
        warnings=option.warnings,
        accepted_warnings=accepted,
        days=days,
    )
    db.add(trip)
    response = details(trip)
    await db.commit()
    return response
