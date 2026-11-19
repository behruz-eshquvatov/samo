from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Annotated, Self
from uuid import NAMESPACE_URL, UUID, uuid5
from zoneinfo import ZoneInfo

from pydantic import AnyHttpUrl, AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from samo.modules.platform.catalog import DESTINATIONS
from samo.modules.transport.schemas import TransportLeg, TransportMode, TransportOption

LOCAL_TIME = ZoneInfo("Asia/Tashkent")
CITY_IDS = {destination.slug: destination.id for destination in DESTINATIONS}
RAIL_CITIES = (CITY_IDS["tashkent"], CITY_IDS["samarkand"])


class ScheduledService(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service_number: str = Field(min_length=1, max_length=32)
    origin_id: UUID
    destination_id: UUID

    @model_validator(mode="after")
    def validate_route(self) -> Self:
        if (self.origin_id, self.destination_id) not in (RAIL_CITIES, RAIL_CITIES[::-1]):
            raise ValueError("The timetable accepts the Tashkent–Samarkand corridor.")
        return self


class Departure(ScheduledService):
    departure_at: AwareDatetime
    arrival_at: AwareDatetime
    source_url: AnyHttpUrl | None = None

    @model_validator(mode="after")
    def validate_times(self) -> Self:
        if self.arrival_at <= self.departure_at:
            raise ValueError("Arrival must follow departure.")
        for value in (self.departure_at, self.arrival_at):
            if value.utcoffset() != value.astimezone(LOCAL_TIME).utcoffset():
                raise ValueError("Use the Uzbekistan local UTC offset for each departure.")
        return self


class WeeklyService(ScheduledService):
    weekdays: set[Annotated[int, Field(ge=1, le=7)]] = Field(min_length=1)
    departure_time: time
    duration_minutes: int = Field(ge=1, le=48 * 60)

    @model_validator(mode="after")
    def validate_local_time(self) -> Self:
        if self.departure_time.tzinfo is not None:
            raise ValueError("Use a local clock time without a UTC offset for weekly services.")
        return self

    def departure_on(self, travel_date: date) -> Departure:
        starts = datetime.combine(travel_date, self.departure_time, LOCAL_TIME)
        return Departure(
            service_number=self.service_number,
            origin_id=self.origin_id,
            destination_id=self.destination_id,
            departure_at=starts,
            arrival_at=starts + timedelta(minutes=self.duration_minutes),
        )


class ScheduleWindow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: str = Field(min_length=1, max_length=120)
    source_url: AnyHttpUrl
    checked_on: date
    valid_from: date | None = None
    valid_through: date | None = None

    @property
    def first_service_date(self) -> date:
        return self.valid_from or self.checked_on

    @model_validator(mode="after")
    def validate_validity(self) -> Self:
        if self.first_service_date < self.checked_on or (
            self.valid_through is not None and self.first_service_date > self.valid_through
        ):
            raise ValueError("Coverage must start on or after review and before any expiry.")
        return self

    def is_current(self) -> bool:
        today = datetime.now(LOCAL_TIME).date()
        return self.checked_on <= today and (
            self.valid_through is None or today <= self.valid_through
        )

    def covers(self, travel_date: date) -> bool:
        return (
            self.is_current()
            and self.first_service_date <= travel_date
            and (self.valid_through is None or travel_date <= self.valid_through)
        )

    def option(
        self, departure: Departure, *, mode: TransportMode, recurring: bool = False
    ) -> TransportOption:
        starts = departure.departure_at.astimezone(LOCAL_TIME)
        ends = departure.arrival_at.astimezone(LOCAL_TIME)
        namespace = "rail" if mode == "train" else mode
        option_id = uuid5(
            NAMESPACE_URL,
            f"samo/{namespace}/{departure.origin_id}/{departure.service_number}/{starts.isoformat()}",
        )
        if recurring:
            # Include the service date so a lookup can regenerate the option without a cache.
            _, middle, version, variant, clock, node = option_id.fields
            option_id = UUID(
                fields=(
                    starts.date().toordinal(),
                    middle,
                    version & 0xFFF | 0x8000,
                    variant,
                    clock,
                    node,
                )
            )
        return TransportOption(
            option_id=option_id,
            mode=mode,
            service_name=departure.service_number,
            service_date=starts.date(),
            legs=[
                TransportLeg(
                    origin_id=departure.origin_id,
                    destination_id=departure.destination_id,
                    departure_at=starts,
                    arrival_at=ends,
                )
            ],
            duration_minutes=max(1, int((ends - starts).total_seconds() // 60)),
            source=self.source,
            source_url=str(departure.source_url or self.source_url),
            schedule_checked_on=self.checked_on,
            data_status="recurring_schedule" if recurring else "published_schedule",
        )


class Timetable(ScheduleWindow):
    valid_through: date
    departures: list[Departure] = Field(max_length=10_000)

    @model_validator(mode="after")
    def validate_departures(self) -> Self:
        seen = set()
        for departure in self.departures:
            travel_date = departure.departure_at.astimezone(LOCAL_TIME).date()
            if not self.first_service_date <= travel_date <= self.valid_through:
                raise ValueError("Departure date is outside the reviewed coverage.")
            key = (departure.service_number, departure.origin_id, departure.departure_at)
            if key in seen:
                raise ValueError("The timetable contains duplicate departures.")
            seen.add(key)
        return self

    def options(self, *, mode: TransportMode = "train") -> dict[UUID, TransportOption]:
        options = (
            self.option(row, mode=mode)
            for row in sorted(self.departures, key=lambda row: row.departure_at)
        )
        return {option.option_id: option for option in options}


class WeeklyTimetable(ScheduleWindow):
    services: list[WeeklyService] = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def validate_services(self) -> Self:
        seen: dict[tuple[str, UUID, time], set[int]] = {}
        for service in self.services:
            key = (service.service_number, service.origin_id, service.departure_time)
            weekdays = seen.setdefault(key, set())
            if weekdays & service.weekdays:
                raise ValueError("The timetable contains overlapping weekly departures.")
            weekdays.update(service.weekdays)
        return self

    def options_on(
        self, travel_date: date, *, mode: TransportMode = "train"
    ) -> list[TransportOption]:
        weekday = travel_date.isoweekday()
        options = []
        for service in sorted(self.services, key=lambda row: row.departure_time):
            if weekday not in service.weekdays:
                continue
            try:
                departure = service.departure_on(travel_date)
            except OverflowError:
                # The arrival falls beyond the maximum representable date.
                continue
            options.append(self.option(departure, mode=mode, recurring=True))
        return options


def load_timetable(path: Path | None) -> Timetable | None:
    return Timetable.model_validate_json(path.read_bytes()) if path is not None else None


def load_weekly_timetable(path: Path | None) -> WeeklyTimetable | None:
    return WeeklyTimetable.model_validate_json(path.read_bytes()) if path is not None else None
