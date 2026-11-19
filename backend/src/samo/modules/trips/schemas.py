from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from samo.modules.places.schemas import PlaceSummary
from samo.modules.planning.schemas import (
    BudgetEstimate,
    PlanFeasibility,
    PlanInput,
    PlanTransfer,
    PreviewToken,
)
from samo.modules.stays.schemas import StaySummary

WarningCode = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,79}$")]
StopStatus = Literal["planned", "completed", "skipped"]


class TripCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    plan_request_id: UUID
    option_id: UUID
    preview_token: PreviewToken
    accepted_warnings: list[WarningCode] = Field(default_factory=list, max_length=30)


class TripListQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: int = Field(default=20, ge=1, le=100)
    cursor: UUID | None = None


class TripSummary(BaseModel):
    trip_id: UUID
    version: int
    start_date: date
    end_date: date
    created_at: AwareDatetime
    updated_at: AwareDatetime
    feasibility_status: PlanFeasibility


class TripList(BaseModel):
    items: list[TripSummary]
    next_cursor: UUID | None


class TripStopView(BaseModel):
    stop_id: UUID
    position: int
    place: PlaceSummary
    status: StopStatus
    status_changed_at: AwareDatetime | None


class StopProgressPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: StopStatus
    expected_trip_version: int = Field(strict=True, ge=1)


class StopProgressResult(BaseModel):
    trip_id: UUID
    version: int
    updated_at: AwareDatetime
    stop: TripStopView


class TripDayView(BaseModel):
    day_id: UUID
    date: date
    destination_id: UUID
    stops: list[TripStopView]
    overnight_stay: StaySummary | None
    arrival_transfer: PlanTransfer | None


class TripTimeline(TripSummary):
    days: list[TripDayView]


class TripDetail(TripTimeline):
    plan_request_id: UUID
    option_id: UUID
    plan_input: PlanInput
    budget: BudgetEstimate
    warnings: list[str]
    accepted_warnings: list[str]
