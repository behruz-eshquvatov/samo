from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.guests.models import GuestSession
from samo.modules.places.hours import availability_on, fits_published_hours
from samo.modules.places.service import place_details
from samo.modules.planning import service as jobs
from samo.modules.planning.models import PlanRequest
from samo.modules.trips.models import Trip, TripDay, TripReplanApplication, TripStop
from samo.modules.trips.replan_generator import UZBEKISTAN_TIME
from samo.modules.trips.replan_schemas import (
    AppliedReplan,
    ReplanApply,
    ReplanInput,
    ReplanJobInput,
    ReplanPreview,
    ReplanProgress,
    ReplanResult,
)
from samo.modules.trips.service import (
    check_version,
    day_view,
    get_trip,
    get_trip_for_update,
    mark_updated,
    require_open_trip,
    stop_view,
)


def applied_response(row: TripReplanApplication) -> AppliedReplan:
    return AppliedReplan(
        **ReplanPreview.model_validate(row.preview).model_dump(),
        trip_id=row.trip_id,
        replan_id=row.replan_id,
        base_trip_version=row.base_trip_version,
        applied_trip_version=row.applied_trip_version,
        applied_at=row.applied_at.astimezone(UTC),
    )


def visit_time_passed(preview: ReplanPreview) -> bool:
    now = datetime.now(UZBEKISTAN_TIME)
    return (
        any(
            change.date < now.date()
            or (
                change.proposed.scheduled_visit is not None
                and change.proposed.scheduled_visit.starts_at <= now
            )
            for change in preview.changes
        )
        or any(
            revision.proposed is not None and revision.proposed.date < now.date()
            for revision in preview.day_revisions
        )
        or any(
            revision.proposed is not None
            and revision.proposed.arrival_transfer is not None
            and revision.proposed.arrival_transfer.option is not None
            and (
                revision.original is None
                or revision.original.arrival_transfer != revision.proposed.arrival_transfer
            )
            and revision.proposed.arrival_transfer.option.legs[0].departure_at <= now
            for revision in preview.day_revisions
        )
    )


def applicable(result: ReplanResult) -> bool:
    return not result.conflicts and bool(
        result.changes or result.day_revisions or result.updated_input
    )


def progress(
    job: PlanRequest, trip: Trip, applied: TripReplanApplication | None = None
) -> ReplanProgress:
    request = ReplanJobInput.from_payload(job.payload).request
    state = "applied" if applied is not None else jobs.job_status(job)
    preview = ReplanResult()
    if state in {"completed", "applied"}:
        preview = ReplanResult.model_validate(
            applied.preview if applied is not None else job.result
        )
    stale = trip.version != request.base_trip_version
    past = visit_time_passed(preview)
    warnings = list(preview.warnings)
    if state == "completed" and stale:
        warnings.append("trip_version_changed")
    if state == "completed" and past:
        warnings.append("replan_date_passed")
    can_apply = state == "completed" and applicable(preview) and not stale and not past
    return ReplanProgress(
        trip_id=trip.id,
        replan_id=job.id,
        base_trip_version=request.base_trip_version,
        status=state,
        can_apply=can_apply,
        new_trip_version_if_applied=trip.version + 1 if can_apply else None,
        poll_url=f"/api/v1/trips/{trip.id}/replans/{job.id}",
        poll_after_ms=1000 if state in {"queued", "running"} else None,
        expires_at=job.expires_at.astimezone(UTC),
        error_code=job.error_code if state == "failed" else None,
        **preview.model_dump(exclude={"warnings", "updated_input"}),
        warnings=list(dict.fromkeys(warnings)),
        applied_trip_version=applied.applied_trip_version if applied is not None else None,
        applied_at=applied.applied_at.astimezone(UTC) if applied is not None else None,
    )


async def create_replan(
    db: AsyncSession,
    guest: GuestSession,
    trip_id: UUID,
    key: str,
    payload: ReplanInput,
    ttl_seconds: int,
) -> ReplanProgress:
    trip = await get_trip_for_update(db, guest.id, trip_id)
    request = ReplanJobInput(trip_id=trip_id, request=payload)
    job = await jobs.find_job_by_key(db, guest.id, key, kind="replan")
    if job is None:
        require_open_trip(trip)
        check_version(trip, payload.base_trip_version)
        job = await jobs.enqueue_job(db, guest, key, request, ttl_seconds, kind="replan")
    elif ReplanJobInput.from_payload(job.payload) != request:
        raise ApiError(409, "idempotency_conflict", "Use a different key for a changed request.")

    applied = await db.get(TripReplanApplication, job.id)
    response = progress(job, trip, applied)
    await db.commit()
    return response


async def get_replan_job(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, replan_id: UUID
) -> PlanRequest:
    job = await jobs.find_job(db, guest_id, replan_id, kind="replan")
    if job is None or UUID(job.payload["trip_id"]) != trip_id:
        raise ApiError(404, "replan_not_found", "The replan was not found.")
    return job


async def get_replan(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, replan_id: UUID
) -> ReplanProgress:
    trip = await get_trip(db, guest_id, trip_id)
    job = await get_replan_job(db, guest_id, trip_id, replan_id)
    applied = await db.get(TripReplanApplication, job.id)
    return progress(job, trip, applied)


async def apply_replan(
    db: AsyncSession,
    guest_id: UUID,
    trip_id: UUID,
    replan_id: UUID,
    key: str,
    payload: ReplanApply,
) -> AppliedReplan:
    trip = await get_trip_for_update(db, guest_id, trip_id)
    existing = await db.scalar(
        select(TripReplanApplication).where(
            TripReplanApplication.trip_id == trip.id, TripReplanApplication.idempotency_key == key
        )
    )
    if existing is not None:
        if (
            existing.replan_id != replan_id
            or existing.base_trip_version != payload.expected_trip_version
        ):
            raise ApiError(
                409, "idempotency_conflict", "Use a different key for a changed request."
            )
        return applied_response(existing)

    job = await get_replan_job(db, guest_id, trip.id, replan_id)
    prior = await db.get(TripReplanApplication, job.id)
    if prior is not None:
        raise ApiError(409, "replan_already_applied", "This replan was already applied.")
    status = jobs.job_status(job)
    if status == "expired":
        raise ApiError(410, "replan_expired", "Request a new replan.")
    if status != "completed":
        raise ApiError(409, "replan_not_ready", "There is no completed replan to apply.")
    check_version(trip, payload.expected_trip_version)
    check_version(trip, ReplanJobInput.from_payload(job.payload).request.base_trip_version)

    preview = ReplanResult.model_validate(job.result)
    require_open_trip(trip)
    if not applicable(preview):
        raise ApiError(
            409, "replan_has_no_changes", "This replan has no feasible changes to apply."
        )
    if visit_time_passed(preview):
        raise ApiError(
            409, "replan_date_passed", "A replacement date has passed. Request a new replan."
        )

    if preview.day_revisions or preview.updated_input:
        trip = await get_trip(db, guest_id, trip_id)
        await apply_day_revisions(db, trip, preview)
    else:
        await apply_replacements(db, trip, preview)
    if preview.updated_estimate:
        trip.budget = preview.updated_estimate.model_dump(mode="json")
    applied_at = mark_updated(trip)
    application = TripReplanApplication(
        trip_id=trip.id,
        replan_id=job.id,
        idempotency_key=key,
        base_trip_version=payload.expected_trip_version,
        applied_trip_version=trip.version,
        applied_at=applied_at,
        preview=preview.model_dump(mode="json", exclude={"updated_input"}),
    )
    db.add(application)
    response = applied_response(application)
    await db.commit()
    return response


async def apply_day_revisions(db: AsyncSession, trip: Trip, preview: ReplanResult) -> None:
    days = {day.id: day for day in trip.days}
    for revision in preview.day_revisions:
        original, proposed = revision.original, revision.proposed
        day = days.get(original.day_id) if original else None
        if original and (day is None or day_view(day) != original):
            raise ApiError(409, "replan_days_changed", "The itinerary changed.")
        if proposed is None:
            assert day is not None
            await db.delete(day)
            continue
        if day is None:
            day = TripDay(id=proposed.day_id, trip_id=trip.id, local_date=proposed.date)
            db.add(day)
        day.destination_id = proposed.destination_id
        day.overnight_stay = (
            proposed.overnight_stay.model_dump(mode="json") if proposed.overnight_stay else None
        )
        day.arrival_transfer = (
            proposed.arrival_transfer.model_dump(mode="json") if proposed.arrival_transfer else None
        )
        old_stops = {stop.stop_id: stop for stop in original.stops} if original else {}
        if original and original.stops == proposed.stops:
            continue
        for stop in proposed.stops:
            if old_stops.get(stop.stop_id) == stop:
                continue
            visit = stop.scheduled_visit
            place = await replacement_place(db, stop.place.place_id)
            hours = availability_on(place.opening_hours, proposed.date)
            if hours.status == "published_closed" or (
                visit
                and (
                    visit.starts_at <= datetime.now(UZBEKISTAN_TIME)
                    or not fits_published_hours(hours, visit.starts_at, visit.ends_at)
                )
            ):
                raise ApiError(
                    409, "replan_hours_changed", "Opening hours or a visit time changed."
                )
        if original:
            by_id = {stop.id: stop for stop in day.stops}
            for stop in original.stops:
                if stop.stop_id not in {item.stop_id for item in proposed.stops}:
                    await db.delete(by_id[stop.stop_id])
            await db.flush()
        for stop in proposed.stops:
            visit_data = (
                stop.scheduled_visit.model_dump(mode="json") if stop.scheduled_visit else None
            )
            if stop.stop_id in old_stops:
                by_id[stop.stop_id].scheduled_visit = visit_data
            else:
                db.add(
                    TripStop(
                        id=stop.stop_id,
                        day_id=day.id,
                        position=stop.position,
                        place=stop.place.model_dump(mode="json"),
                        status=stop.status,
                        status_changed_at=stop.status_changed_at,
                        scheduled_visit=visit_data,
                    )
                )
    if preview.updated_input:
        plan = preview.updated_input
        trip.plan_input = plan.model_dump(mode="json")
        trip.end_date = plan.end_date
        trip.budget_settings.amount = plan.budget.amount
        trip.budget_settings.currency = plan.budget.currency


async def apply_replacements(db: AsyncSession, trip: Trip, preview: ReplanResult) -> None:
    ids = [change.previous.stop_id for change in preview.changes]
    stops = {
        row.id: row
        for row in await db.scalars(
            select(TripStop)
            .join(TripDay, TripDay.id == TripStop.day_id)
            .where(TripDay.trip_id == trip.id, TripStop.id.in_(ids))
        )
    }
    for change in preview.changes:
        stop = stops.get(change.previous.stop_id)
        if stop is None or stop.day_id != change.day_id or stop_view(stop) != change.previous:
            raise ApiError(409, "replan_stops_changed", "The stops changed. Request a new replan.")
        place = await replacement_place(db, change.proposed.place.place_id)
        hours = availability_on(place.opening_hours, change.date)
        visit = change.proposed.scheduled_visit
        if hours.status == "published_closed" or (
            visit is not None and not fits_published_hours(hours, visit.starts_at, visit.ends_at)
        ):
            raise ApiError(
                409, "replan_hours_changed", "Opening hours changed. Request a new replan."
            )
        await db.delete(stop)
    # Free the original positions before inserting the replacement rows in the same transaction.
    await db.flush()
    db.add_all(
        TripStop(
            id=change.proposed.stop_id,
            day_id=change.day_id,
            position=change.proposed.position,
            place=change.proposed.place.model_dump(mode="json"),
            status="planned",
            scheduled_visit=change.proposed.scheduled_visit.model_dump(mode="json")
            if change.proposed.scheduled_visit
            else None,
        )
        for change in preview.changes
    )


async def replacement_place(db: AsyncSession, place_id: UUID):
    try:
        return await place_details(db, place_id, "en")
    except ApiError as error:
        if error.status_code != 404:
            raise
        raise ApiError(
            409, "replan_place_unavailable", "A proposed place is no longer published."
        ) from error
