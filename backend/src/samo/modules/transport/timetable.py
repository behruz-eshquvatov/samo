from datetime import date, datetime
from pathlib import Path
from typing import Self
from uuid import NAMESPACE_URL, UUID, uuid5
from zoneinfo import ZoneInfo

from pydantic import AnyHttpUrl, AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from samo.modules.platform.catalog import DESTINATIONS
from samo.modules.transport.schemas import TransportLeg, TransportOption

LOCAL_TIME = ZoneInfo("Asia/Tashkent")
CITY_IDS = {destination.slug: destination.id for destination in DESTINATIONS}
RAIL_CITIES = (CITY_IDS["tashkent"], CITY_IDS["samarkand"])


class Departure(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service_number: str = Field(min_length=1, max_length=32)
    origin_id: UUID
    destination_id: UUID
    departure_at: AwareDatetime
    arrival_at: AwareDatetime

    @model_validator(mode="after")
    def validate_times(self) -> Self:
        if (self.origin_id, self.destination_id) not in (RAIL_CITIES, RAIL_CITIES[::-1]):
            raise ValueError("The timetable accepts the Tashkent–Samarkand corridor.")
        if self.arrival_at <= self.departure_at:
            raise ValueError("Arrival must follow departure.")
        for value in (self.departure_at, self.arrival_at):
            if value.utcoffset() != value.astimezone(LOCAL_TIME).utcoffset():
                raise ValueError("Use the Uzbekistan local UTC offset for each departure.")
        return self


class Timetable(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source: str = Field(min_length=1, max_length=120)
    source_url: AnyHttpUrl
    checked_on: date
    valid_from: date | None = None
    valid_through: date
    departures: list[Departure] = Field(max_length=10_000)

    @model_validator(mode="after")
    def validate_validity(self) -> Self:
        first_service_date = self.valid_from or self.checked_on
        if not self.checked_on <= first_service_date <= self.valid_through:
            raise ValueError("The coverage must start between the review and expiry dates.")
        seen = set()
        for departure in self.departures:
            travel_date = departure.departure_at.astimezone(LOCAL_TIME).date()
            if not first_service_date <= travel_date <= self.valid_through:
                raise ValueError("Departure date is outside the reviewed coverage.")
            key = (departure.service_number, departure.origin_id, departure.departure_at)
            if key in seen:
                raise ValueError("The timetable contains duplicate departures.")
            seen.add(key)
        return self

    def is_current(self) -> bool:
        return self.checked_on <= datetime.now(LOCAL_TIME).date() <= self.valid_through

    def covers(self, travel_date: date) -> bool:
        return self.is_current() and (
            (self.valid_from or self.checked_on) <= travel_date <= self.valid_through
        )

    def options(self) -> dict[UUID, TransportOption]:
        options = {}
        for departure in sorted(self.departures, key=lambda row: row.departure_at):
            starts = departure.departure_at.astimezone(LOCAL_TIME)
            ends = departure.arrival_at.astimezone(LOCAL_TIME)
            option_id = uuid5(
                NAMESPACE_URL,
                f"samo/rail/{departure.origin_id}/{departure.service_number}/{starts.isoformat()}",
            )
            options[option_id] = TransportOption(
                option_id=option_id,
                mode="train",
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
                source_url=str(self.source_url),
                schedule_checked_on=self.checked_on,
                data_status="published_schedule",
            )
        return options


def load_timetable(path: Path | None) -> Timetable | None:
    return Timetable.model_validate_json(path.read_bytes()) if path is not None else None
