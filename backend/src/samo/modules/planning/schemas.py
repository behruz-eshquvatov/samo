from datetime import date
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from samo.modules.guests.schemas import Money
from samo.modules.places.schemas import PlaceSummary, Source
from samo.modules.stays.schemas import StaySummary
from samo.modules.transport.schemas import TransportMode, TransportOption

PlaceCategoryCode = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,31}$")]
PlanStatus = Literal["queued", "running", "completed", "failed", "expired"]
PlanFeasibility = Literal["needs_verification"]
PreviewToken = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{43}$")]


class PlanConstraints(BaseModel):
    model_config = ConfigDict(extra="forbid")

    excluded_transport_modes: list[TransportMode] = Field(default_factory=list, max_length=4)
    preferred_transport_modes: list[TransportMode] = Field(default_factory=list, max_length=4)
    excluded_place_categories: list[PlaceCategoryCode] = Field(default_factory=list, max_length=20)
    preferred_place_categories: list[PlaceCategoryCode] = Field(default_factory=list, max_length=20)
    excluded_destination_ids: list[UUID] = Field(default_factory=list, max_length=20)
    hard_budget_limit: bool = False
    require_verified_connections: bool = False
    max_daily_walking_m: int | None = Field(default=None, ge=0, le=100_000)
    lodging_price_ceiling: Money | None = None
    pace: Literal["relaxed", "moderate", "fast"] = "moderate"
    local_routing_mode: Literal["walking", "driving"] = "walking"


class PlanInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_date: date
    end_date: date
    start_city_id: UUID
    preferred_city_ids: list[UUID] = Field(default_factory=list, max_length=4)
    must_visit_place_ids: list[UUID] = Field(default_factory=list, max_length=20)
    confirmed_transport_option_ids: list[UUID] = Field(default_factory=list, max_length=4)
    budget: Money
    constraints: PlanConstraints = Field(default_factory=PlanConstraints)
    option_count: int = Field(default=3, ge=1, le=3)

    @property
    def days(self) -> int:
        return (self.end_date - self.start_date).days + 1

    @property
    def city_ids(self) -> list[UUID]:
        return [self.start_city_id, *self.preferred_city_ids]

    @model_validator(mode="after")
    def validate_trip(self) -> Self:
        if not 1 <= self.days <= 30:
            raise ValueError("Choose a trip of 1 to 30 calendar days.")
        if len(set(self.city_ids)) != len(self.city_ids):
            raise ValueError("Each city may appear only once.")
        if set(self.city_ids) & set(self.constraints.excluded_destination_ids):
            raise ValueError("A chosen destination is also excluded.")
        if self.days < len(self.city_ids):
            raise ValueError("Allow at least one day for each city.")
        if len(set(self.must_visit_place_ids)) != len(self.must_visit_place_ids):
            raise ValueError("Each required place may appear only once.")
        if len(set(self.confirmed_transport_option_ids)) != len(
            self.confirmed_transport_option_ids
        ):
            raise ValueError("Each confirmed transport reference may appear only once.")
        return self


class PlanProgress(BaseModel):
    request_id: UUID
    status: PlanStatus
    poll_url: str
    poll_after_ms: int | None
    created_at: AwareDatetime
    expires_at: AwareDatetime
    error_code: str | None


class PlanTransfer(BaseModel):
    origin_id: UUID
    destination_id: UUID
    option: TransportOption | None


class ScheduledVisit(BaseModel):
    place_id: UUID
    starts_at: AwareDatetime
    ends_at: AwareDatetime
    hours_source: Source
    entry_note: str | None = None
    travel_duration_s: float | None = Field(default=None, ge=0)
    travel_distance_m: float | None = Field(default=None, ge=0)
    routing_profile: Literal["walking", "driving"] | None = None
    routing_graph_version: str | None = None
    travel_time_status: Literal["estimated", "unknown"] = "unknown"
    preference: Literal["required", "optional"] = "optional"


class PlanDay(BaseModel):
    date: date
    destination_id: UUID
    activities: list[PlaceSummary]
    overnight_stay: StaySummary | None
    arrival_transfer: PlanTransfer | None
    scheduled_visits: list[ScheduledVisit] = Field(default_factory=list)
    routing_warnings: list[str] = Field(default_factory=list)


class BudgetEstimate(BaseModel):
    requested: Money
    estimated_subtotal: Money | None
    unknown_lodging_nights: int
    unknown_intercity_legs: int
    unknown_activity_costs: int


class PlanOption(BaseModel):
    option_id: UUID
    preview_token: PreviewToken
    feasibility_status: PlanFeasibility = "needs_verification"
    generated_at: AwareDatetime
    days: list[PlanDay] = Field(min_length=1, max_length=30)
    budget: BudgetEstimate
    warnings: list[str]


class PlanOptions(BaseModel):
    request_id: UUID
    items: list[PlanOption]
    warnings: list[str]
