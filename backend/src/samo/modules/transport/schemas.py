from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, computed_field

from samo.modules.guests.schemas import Money

TransportMode = Literal["train", "bus", "flight", "taxi"]
DirectionsMode = Literal["walking", "driving"]

Latitude = Annotated[float, Field(ge=-90, le=90)]
Longitude = Annotated[float, Field(ge=-180, le=180)]
Nonnegative = Annotated[float, Field(ge=0, allow_inf_nan=False)]


class TransportSearch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    origin_id: UUID
    destination_id: UUID
    date: date
    mode: TransportMode | None = None
    limit: int = Field(default=20, ge=1, le=100)


class OperatorLink(BaseModel):
    operator: str
    url: str


class Corridor(BaseModel):
    destination_ids: tuple[UUID, UUID]
    mode: TransportMode
    data_status: Literal[
        "operator_link", "illustrative", "published_schedule", "recurring_schedule"
    ]
    operator_link: OperatorLink


class TransportCapabilities(BaseModel):
    corridors: list[Corridor]
    directions_modes: list[DirectionsMode]


class TransportLeg(BaseModel):
    origin_id: UUID
    destination_id: UUID
    departure_at: AwareDatetime
    arrival_at: AwareDatetime
    timezone: Literal["Asia/Tashkent"] = "Asia/Tashkent"


class TransportOption(BaseModel):
    option_id: UUID
    mode: TransportMode
    service_name: str
    service_date: date
    legs: list[TransportLeg] = Field(min_length=1)
    duration_minutes: int = Field(ge=1)
    source: str
    source_url: str | None = None
    schedule_checked_on: date | None = None
    data_status: Literal["illustrative", "published_schedule", "recurring_schedule"]
    fare: Money | None = None
    availability: Literal["unknown"] = "unknown"

    @computed_field
    @property
    def price_status(self) -> Literal["unknown", "estimated"]:
        return "estimated" if self.fare is not None else "unknown"

    @computed_field
    @property
    def duration_status(self) -> Literal["estimated", "scheduled"]:
        return (
            "scheduled"
            if self.mode != "bus" and self.data_status != "illustrative"
            else "estimated"
        )


class TransportResults(BaseModel):
    status: Literal["illustrative", "unavailable", "no_results", "ok"]
    items: list[TransportOption]
    warnings: list[str] = Field(default_factory=list)
    operator_links: list[OperatorLink] = Field(default_factory=list)


class DirectionsQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    origin_lat: Latitude
    origin_lon: Longitude
    destination_lat: Latitude
    destination_lon: Longitude
    mode: DirectionsMode = "walking"
    steps: bool = False


class LineString(BaseModel):
    type: Literal["LineString"]
    coordinates: list[tuple[Longitude, Latitude]] = Field(min_length=2)


class RouteManeuver(BaseModel):
    location: tuple[Longitude, Latitude]
    type: str
    modifier: str | None = None


class RouteStep(BaseModel):
    distance: Nonnegative
    duration: Nonnegative
    name: str
    geometry: LineString
    maneuver: RouteManeuver


class RouteLeg(BaseModel):
    duration: Nonnegative
    distance: Nonnegative
    summary: str = ""
    steps: list[RouteStep] = Field(default_factory=list)


class DirectionsRoute(BaseModel):
    mode: DirectionsMode
    geometry: LineString
    duration_seconds: Nonnegative
    distance_meters: Nonnegative
    source: Literal["osrm"] = "osrm"
    legs: list[RouteLeg] = Field(default_factory=list)
    status: Literal["estimated"] = "estimated"
    graph_version: str | None = None
    profile_name: str | None = None
    attribution: str = "OSRM; © OpenStreetMap contributors"
