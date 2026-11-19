from datetime import date, datetime
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import AwareDatetime, BaseModel

from samo.modules.places.schemas import OpeningHours, Source

LOCAL_TIME = ZoneInfo("Asia/Tashkent")


class VisitAvailability(BaseModel):
    date: date
    status: Literal["published_open", "published_closed", "unknown"]
    opens_at: AwareDatetime | None = None
    closes_at: AwareDatetime | None = None
    source: Source | None = None
    entry_note: str | None = None


def availability_on(hours: OpeningHours | None, day: date) -> VisitAvailability:
    if (
        hours is None
        or hours.valid_through is None
        or hours.source.data_status not in {"published_hours", "verified"}
        or not hours.source.checked_on <= day <= hours.valid_through
        or datetime.now(LOCAL_TIME).date() > hours.valid_through
    ):
        return VisitAvailability(date=day, status="unknown")
    if day in hours.closed_dates or (
        hours.open_weekdays is not None and day.isoweekday() not in hours.open_weekdays
    ):
        return VisitAvailability(date=day, status="published_closed", source=hours.source)
    if hours.open_weekdays is None:
        return VisitAvailability(date=day, status="unknown")
    return VisitAvailability(
        date=day,
        status="published_open",
        opens_at=datetime.combine(day, hours.opens_at, LOCAL_TIME),
        closes_at=datetime.combine(
            day, hours.closing_overrides.get(day.isoweekday(), hours.closes_at), LOCAL_TIME
        ),
        source=hours.source,
        entry_note=hours.entry_note,
    )


def fits_published_hours(hours: VisitAvailability, starts: datetime, ends: datetime) -> bool:
    return (
        hours.opens_at is not None
        and hours.closes_at is not None
        and hours.opens_at <= starts < ends <= hours.closes_at
    )
