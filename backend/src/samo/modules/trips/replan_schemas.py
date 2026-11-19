from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from samo.modules.planning.schemas import PlanStatus
from samo.modules.trips.schemas import TripStopView


class ReplanInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    base_trip_version: int = Field(strict=True, ge=1)
    reason: Literal["skipped_stop"] = "skipped_stop"
    stop_ids: list[UUID] = Field(default_factory=list, max_length=90)
    locked_item_ids: list[UUID] = Field(default_factory=list, max_length=90)


class ReplanJobInput(ReplanInput):
    trip_id: UUID


class ReplanChange(BaseModel):
    action: Literal["replace"] = "replace"
    day_id: UUID
    date: date
    previous: TripStopView
    proposed: TripStopView


class ReplanPreview(BaseModel):
    changes: list[ReplanChange] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    unhandled_stop_ids: list[UUID] = Field(default_factory=list)


class ReplanProgress(ReplanPreview):
    trip_id: UUID
    replan_id: UUID
    base_trip_version: int
    status: PlanStatus | Literal["applied"]
    can_apply: bool
    new_trip_version_if_applied: int | None
    poll_url: str
    poll_after_ms: int | None
    expires_at: AwareDatetime
    error_code: str | None
    applied_trip_version: int | None
    applied_at: AwareDatetime | None


class ReplanApply(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_trip_version: int = Field(strict=True, ge=1)


class AppliedReplan(ReplanPreview):
    trip_id: UUID
    replan_id: UUID
    base_trip_version: int
    applied_trip_version: int
    applied_at: AwareDatetime
