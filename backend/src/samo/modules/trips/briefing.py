from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.errors import ApiError
from samo.modules.places.hours import (
    LOCAL_TIME,
    VisitAvailability,
    availability_on,
    fits_published_hours,
)
from samo.modules.places.models import Place
from samo.modules.places.schemas import OpeningHours
from samo.modules.trips.schemas import TripDayView
from samo.modules.trips.service import day_view, get_trip


class BriefingStopHours(BaseModel):
    stop_id: UUID
    availability: VisitAvailability
    catalog_checked_on: date | None
    catalog_valid_through: date | None


class TripBriefing(TripDayView):
    trip_id: UUID
    version: int
    timezone: Literal["Asia/Tashkent"] = "Asia/Tashkent"
    next_planned_stop_id: UUID | None
    stop_hours: list[BriefingStopHours]
    warnings: list[str]


async def get_briefing(
    db: AsyncSession, guest_id: UUID, trip_id: UUID, on_date: date | None
) -> TripBriefing:
    trip = await get_trip(db, guest_id, trip_id)
    selected = on_date or max(datetime.now(LOCAL_TIME).date(), trip.start_date)
    saved_day = next((day for day in trip.days if day.local_date == selected), None)
    if saved_day is None:
        raise ApiError(404, "trip_day_not_found", "Choose a date within this trip.")

    day = day_view(saved_day)
    planned = [stop for stop in day.stops if stop.status == "planned"]
    current_hours = {}
    if planned:
        rows = await db.execute(
            select(Place.id, Place.opening_hours).where(
                Place.id.in_([stop.place.place_id for stop in planned])
            )
        )
        current_hours = {
            place_id: OpeningHours.model_validate(hours) for place_id, hours in rows if hours
        }

    hours_by_stop = []
    warnings = []
    if planned or day.arrival_transfer is not None:
        warnings.append("local_routes_unverified")
    if any(stop.scheduled_visit is None for stop in planned):
        warnings.append("some_visits_are_untimed")
    for stop in planned:
        hours = current_hours.get(stop.place.place_id)
        availability = availability_on(hours, day.date)
        hours_by_stop.append(
            BriefingStopHours(
                stop_id=stop.stop_id,
                availability=availability,
                catalog_checked_on=hours.source.checked_on if hours else None,
                catalog_valid_through=hours.valid_through if hours else None,
            )
        )
        visit = stop.scheduled_visit
        if availability.status == "unknown":
            warnings.append("planned_stop_hours_unverified")
        elif availability.status == "published_closed":
            warnings.append("planned_stop_published_closed")
        elif visit is not None and not fits_published_hours(
            availability, visit.starts_at, visit.ends_at
        ):
            warnings.append("scheduled_visit_outside_published_hours")

    if day.arrival_transfer is not None:
        transfer = day.arrival_transfer.option
        if transfer is None:
            warnings.append("intercity_transport_unverified")
        elif transfer.data_status == "illustrative":
            warnings.append("illustrative_intercity_transport")
        elif transfer.data_status == "recurring_schedule":
            warnings.append("recurring_schedule_check_operator_for_date")
        else:
            warnings.append("published_transfer_availability_unverified")
    if day.overnight_stay is not None:
        warnings.append("room_availability_unverified")
    elif day.date < trip.end_date:
        warnings.append("no_eligible_overnight_stay")

    return TripBriefing(
        **day.model_dump(),
        trip_id=trip.id,
        version=trip.version,
        next_planned_stop_id=planned[0].stop_id if planned else None,
        stop_hours=hours_by_stop,
        warnings=list(dict.fromkeys(warnings)),
    )
