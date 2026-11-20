"""Provider-neutral flight contract. AeroAPI HTTP mapping is pending schema verification."""

from datetime import date, datetime
from typing import Literal, Protocol

from pydantic import AwareDatetime, BaseModel


class FlightStatus(BaseModel):
    flight_number: str
    flight_date: date
    provider_flight_id: str | None = None
    airline: str | None = None
    origin_airport: str | None = None
    destination_airport: str | None = None
    scheduled_departure: AwareDatetime | None = None
    scheduled_arrival: AwareDatetime | None = None
    estimated_departure: AwareDatetime | None = None
    estimated_arrival: AwareDatetime | None = None
    actual_departure: AwareDatetime | None = None
    actual_arrival: AwareDatetime | None = None
    departure_delay_seconds: int | None = None
    cancelled: bool | None = None
    diverted: bool | None = None
    source: str | None = None
    updated_at: AwareDatetime | None = None
    data_status: Literal["unknown", "fresh", "stale", "unavailable"] = "unknown"


class AirportDelayStatus(BaseModel):
    airport_code: str
    delay_seconds: int | None = None
    source: str | None = None
    updated_at: AwareDatetime | None = None
    data_status: Literal["unknown", "fresh", "stale", "unavailable"] = "unknown"


class FlightStatusProvider(Protocol):
    async def get_flight_status(self, flight_number: str, flight_date: date) -> FlightStatus: ...
    async def get_airport_delays(self, airport_code: str) -> AirportDelayStatus: ...


class DisabledFlightStatusProvider:
    async def get_flight_status(self, flight_number: str, flight_date: date) -> FlightStatus:
        return FlightStatus(
            flight_number=flight_number, flight_date=flight_date, data_status="unavailable"
        )

    async def get_airport_delays(self, airport_code: str) -> AirportDelayStatus:
        return AirportDelayStatus(airport_code=airport_code, data_status="unavailable")


def needs_disruption_review(status: FlightStatus, now: datetime, max_age_seconds=300) -> bool:
    """Only a signal to offer a proposal; never writes a trip or performs a booking."""
    if status.data_status != "fresh" or status.updated_at is None:
        return False
    age = (now - status.updated_at).total_seconds()
    return 0 <= age <= max_age_seconds and (status.cancelled is True or status.diverted is True)
