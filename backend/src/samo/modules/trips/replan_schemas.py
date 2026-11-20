from datetime import date
from enum import StrEnum
from typing import Annotated, Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator

from samo.modules.guests.schemas import Money
from samo.modules.planning.schemas import BudgetEstimate, PlaceCategoryCode, PlanInput, PlanStatus
from samo.modules.transport.routing_schemas import GeoPoint
from samo.modules.transport.schemas import TransportMode
from samo.modules.trips.schemas import TripDayView, TripStopView


class ReplanReason(StrEnum):
    SKIPPED_STOP = "skipped_stop"
    DELAY = "delay"
    DESTINATION_CHANGE = "destination_change"
    TRANSPORT_CHANGE = "transport_change"
    BUDGET_CHANGE = "budget_change"
    TRIP_EXTENSION = "trip_extension"
    PREFERENCE_CHANGE = "preference_change"
    TRANSPORT_DISRUPTION = "transport_disruption"


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ReplanBase(StrictInput):
    base_trip_version: int = Field(strict=True, ge=1)
    locked_item_ids: list[UUID] = Field(default_factory=list, max_length=90)
    preserve_confirmed_transport: Literal[True] = True

    @field_validator("locked_item_ids")
    @classmethod
    def normalize_locks(cls, ids: list[UUID]) -> list[UUID]:
        return sorted(set(ids))


class SkippedReplan(ReplanBase):
    reason: Literal[ReplanReason.SKIPPED_STOP] = ReplanReason.SKIPPED_STOP
    stop_ids: list[UUID] = Field(default_factory=list, max_length=90)

    @field_validator("stop_ids")
    @classmethod
    def normalize_stops(cls, ids: list[UUID]) -> list[UUID]:
        return sorted(set(ids))


class DelayChanges(StrictInput):
    delay_minutes: int = Field(ge=1, le=1440)
    affected_date: date
    current_location: GeoPoint | None = None
    consent_location: bool = False

    @model_validator(mode="after")
    def location_consent(self):
        if self.current_location is not None and not self.consent_location:
            raise ValueError("Current location requires consent_location=true")
        return self


class DelayReplan(ReplanBase):
    reason: Literal[ReplanReason.DELAY]
    changes: DelayChanges


class DestinationChanges(StrictInput):
    destination_ids: list[UUID] = Field(min_length=1, max_length=5)


class DestinationReplan(ReplanBase):
    reason: Literal[ReplanReason.DESTINATION_CHANGE]
    changes: DestinationChanges


class TransportChanges(StrictInput):
    excluded_transport_modes: list[TransportMode] = Field(default_factory=list, max_length=4)
    preferred_transport_modes: list[TransportMode] = Field(default_factory=list, max_length=4)


class TransportReplan(ReplanBase):
    reason: Literal[ReplanReason.TRANSPORT_CHANGE]
    changes: TransportChanges


class BudgetChanges(StrictInput):
    budget: Money
    hard_limit: bool = False


class BudgetReplan(ReplanBase):
    reason: Literal[ReplanReason.BUDGET_CHANGE]
    changes: BudgetChanges


class ExtensionChanges(StrictInput):
    end_date: date


class ExtensionReplan(ReplanBase):
    reason: Literal[ReplanReason.TRIP_EXTENSION]
    changes: ExtensionChanges


class PreferenceChanges(StrictInput):
    local_routing_mode: Literal["walking", "driving"] | None = None
    excluded_place_categories: list[PlaceCategoryCode] = Field(default_factory=list, max_length=20)
    preferred_place_categories: list[PlaceCategoryCode] = Field(default_factory=list, max_length=20)
    pace: Literal["relaxed", "moderate", "fast"] = "moderate"


class PreferenceReplan(ReplanBase):
    reason: Literal[ReplanReason.PREFERENCE_CHANGE]
    changes: PreferenceChanges


class DisruptionChanges(StrictInput):
    option_id: UUID
    disruption: Literal["missed", "cancelled"]


class DisruptionReplan(ReplanBase):
    reason: Literal[ReplanReason.TRANSPORT_DISRUPTION]
    changes: DisruptionChanges


ReplanInput = (
    SkippedReplan
    | Annotated[
        DelayReplan
        | DestinationReplan
        | TransportReplan
        | BudgetReplan
        | ExtensionReplan
        | PreferenceReplan
        | DisruptionReplan,
        Field(discriminator="reason"),
    ]
)


class ReplanJobInput(BaseModel):
    trip_id: UUID
    request: ReplanInput

    @classmethod
    def from_payload(cls, payload: dict) -> "ReplanJobInput":
        if "request" in payload:
            return cls.model_validate(payload)
        # Jobs created before typed revisions stored the skipped-stop fields at the top level.
        return cls(
            trip_id=payload["trip_id"],
            request=SkippedReplan.model_validate(
                {key: value for key, value in payload.items() if key != "trip_id"}
            ),
        )


class ReplanChange(BaseModel):
    action: Literal["replace", "reschedule"] = "replace"
    day_id: UUID
    date: date
    previous: TripStopView
    proposed: TripStopView


class DayRevision(BaseModel):
    original: TripDayView | None = None
    proposed: TripDayView | None = None


class ReplanPreview(BaseModel):
    updated_local_travel_duration_s: float | None = Field(default=None, ge=0)
    changes: list[ReplanChange] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    unhandled_stop_ids: list[UUID] = Field(default_factory=list)
    day_revisions: list[DayRevision] = Field(default_factory=list)
    original_estimate: BudgetEstimate | None = None
    updated_estimate: BudgetEstimate | None = None
    conflicts: list[str] = Field(default_factory=list)


class ReplanResult(ReplanPreview):
    updated_input: PlanInput | None = None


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
