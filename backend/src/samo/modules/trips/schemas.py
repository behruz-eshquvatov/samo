from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from samo.modules.guests.schemas import Money
from samo.modules.places.schemas import PlaceSummary
from samo.modules.planning.schemas import (
    BudgetEstimate,
    PlanFeasibility,
    PlanInput,
    PlanTransfer,
    PreviewToken,
    ScheduledVisit,
)
from samo.modules.stays.schemas import StaySummary

WarningCode = Annotated[str, Field(pattern=r"^[a-z][a-z0-9_]{0,79}$")]
StopStatus = Literal["planned", "completed", "skipped"]
BudgetCategory = Literal[
    "lodging", "intercity_transport", "local_transport", "food", "activities", "other"
]
CapAmount = Annotated[Decimal, Field(ge=0, max_digits=14, decimal_places=2)]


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
    title: str | None = None
    version: int
    start_date: date
    end_date: date
    created_at: AwareDatetime
    updated_at: AwareDatetime
    feasibility_status: PlanFeasibility


class TripList(BaseModel):
    items: list[TripSummary]
    next_cursor: UUID | None


class TripMetadataPatch(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    expected_trip_version: int = Field(strict=True, ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=100, pattern=r"^[^\x00\r\n]+$")
    note: str | None = Field(default=None, min_length=1, max_length=1000, pattern=r"^[^\x00]+$")

    @model_validator(mode="after")
    def require_metadata(self) -> Self:
        if not self.model_fields_set.intersection({"title", "note"}):
            raise ValueError("Provide a title or note to update.")
        return self


class TripStopView(BaseModel):
    stop_id: UUID
    position: int
    place: PlaceSummary
    status: StopStatus
    status_changed_at: AwareDatetime | None
    scheduled_visit: ScheduledVisit | None = None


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


class TripBudgetSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    limit: Money
    category_caps: dict[BudgetCategory, CapAmount] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_caps(self) -> Self:
        if any(cap > self.limit.amount for cap in self.category_caps.values()):
            raise ValueError("Each category cap must be at most the trip budget.")
        return self


class TripBudgetUpdate(TripBudgetSettings):
    expected_trip_version: int = Field(strict=True, ge=1)


class CurrencyTotal(BaseModel):
    amount: Decimal
    currency: str


class BudgetCategoryEstimate(BaseModel):
    category: BudgetCategory
    estimated_totals: list[CurrencyTotal]
    actual_totals: list[CurrencyTotal]
    unknown_cost_count: int | None


class TripBudgetSummary(TripBudgetSettings):
    trip_id: UUID
    version: int
    updated_at: AwareDatetime
    estimated_totals: list[CurrencyTotal]
    categories: list[BudgetCategoryEstimate]
    actual_totals: list[CurrencyTotal]
    warnings: list[str]


class ExpenseMoney(Money):
    amount: Decimal = Field(gt=0, max_digits=14, decimal_places=2)


def to_utc(value: datetime) -> datetime:
    try:
        return value.astimezone(UTC)
    except OverflowError as error:
        raise ValueError("Use a time representable in UTC.") from error


ExpenseTime = Annotated[AwareDatetime, AfterValidator(to_utc)]
ExpenseNote = Annotated[str, Field(min_length=1, max_length=200, pattern=r"^[^\x00]*$")]


class ExpenseCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    cost: ExpenseMoney
    category: BudgetCategory
    spent_at: ExpenseTime
    note: ExpenseNote | None = None


class ExpensePatch(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    expected_version: int = Field(strict=True, ge=1)
    cost: ExpenseMoney | None = None
    category: BudgetCategory | None = None
    spent_at: ExpenseTime | None = None
    note: ExpenseNote | None = None

    @model_validator(mode="after")
    def validate_fields(self) -> Self:
        fields = self.model_fields_set - {"expected_version"}
        if not fields:
            raise ValueError("Provide at least one field to update.")
        if any(getattr(self, name) is None for name in fields - {"note"}):
            raise ValueError("Only the note can be cleared with null.")
        return self


class ExpenseView(ExpenseCreate):
    expense_id: UUID
    trip_id: UUID
    version: int
    created_at: AwareDatetime
    updated_at: AwareDatetime


class ExpenseList(BaseModel):
    items: list[ExpenseView]
    next_cursor: UUID | None


class TripDetail(TripTimeline):
    note: str | None = None
    plan_request_id: UUID
    option_id: UUID
    plan_input: PlanInput
    budget: BudgetEstimate
    budget_settings: TripBudgetSettings
    warnings: list[str]
    accepted_warnings: list[str]
