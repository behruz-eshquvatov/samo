from datetime import date, time
from decimal import Decimal
from typing import Annotated, Generic, Literal, Self, TypeVar
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from samo.modules.platform.schemas import LanguageCode

CategoryCode = Literal["market", "religious_site", "restaurant", "landmark", "museum"]


class PlaceCategory(BaseModel):
    code: CategoryCode
    names: dict[LanguageCode, str]


class PlaceFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    destination_id: UUID | None = None
    category: CategoryCode | None = None
    tag: str | None = Field(default=None, pattern=r"^[a-z0-9_]+$", max_length=40)
    dish: str | None = Field(default=None, pattern=r"^[a-z0-9]+(?:[-_][a-z0-9]+)*$", max_length=40)
    wheelchair_accessible: bool | None = Field(
        default=None, description="Filter by reported wheelchair access at the entrance."
    )
    max_price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    language: LanguageCode = "en"
    limit: int = Field(default=20, ge=1, le=100)
    cursor: UUID | None = None

    @model_validator(mode="after")
    def validate_price_filter(self) -> Self:
        if (self.max_price is None) != (self.currency is None):
            raise ValueError("Provide max_price and currency together.")
        return self


class NearbyFilters(PlaceFilters):
    routing_profile: Literal["walking", "driving"] | None = None
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    radius_m: int = Field(default=2000, ge=1, le=20_000)
    consent_location: Literal["true"] = Field(
        description="Send true after the guest agrees to share this position for the search."
    )


class Coordinates(BaseModel):
    lat: float
    lon: float


class Source(BaseModel):
    name: str
    url: str
    checked_on: date
    data_status: Literal["verified", "published_hours", "published_listing", "estimated"]


class PriceRange(BaseModel):
    min_amount: Decimal
    max_amount: Decimal
    currency: str
    source: Source


Weekday = Annotated[int, Field(ge=1, le=7)]


class OpeningHours(BaseModel):
    model_config = ConfigDict(extra="forbid")

    opens_at: time
    closes_at: time
    timezone: Literal["Asia/Tashkent"] = "Asia/Tashkent"
    source: Source
    open_weekdays: list[Weekday] | None = Field(default=None, max_length=7)
    valid_through: date | None = None
    closed_dates: list[date] = Field(default_factory=list, max_length=366)
    closing_overrides: dict[Weekday, time] = Field(default_factory=dict)
    entry_note: str | None = Field(default=None, max_length=240)

    @model_validator(mode="after")
    def validate_schedule(self) -> Self:
        if self.opens_at.tzinfo is not None or self.closes_at.tzinfo is not None:
            raise ValueError("Opening and closing times must use local wall time.")
        if self.closes_at <= self.opens_at:
            raise ValueError("Closing time must follow opening time on the same day.")
        if any(
            value.tzinfo is not None or value <= self.opens_at
            for value in self.closing_overrides.values()
        ):
            raise ValueError("Alternate closing times must follow opening time in local time.")
        if self.open_weekdays is not None or self.closed_dates:
            if self.valid_through is None or self.valid_through < self.source.checked_on:
                raise ValueError("Dated hours need a valid-through date on or after review.")
        return self


class PlaceSummary(BaseModel):
    place_id: UUID
    destination_id: UUID
    category: CategoryCode
    tags: list[str] = Field(default_factory=list)
    name: str
    coordinates: Coordinates
    location_source: Source
    wheelchair_accessible: bool | None
    accessibility_source: Source | None
    price_range: PriceRange | None
    opening_hours: OpeningHours | None = None
    dishes: dict[str, Source]
    is_partner: Literal[False] = False
    is_sponsored: Literal[False] = False
    travel_duration_s: float | None = None
    road_distance_m: float | None = None
    routing_profile: Literal["walking", "driving"] | None = None
    travel_time_status: Literal["not_requested", "estimated", "unreachable", "unavailable"] = (
        "not_requested"
    )


class NearbyPlace(PlaceSummary):
    distance_m: float


class PlaceDetail(PlaceSummary):
    description: str
    identity_source: Source


class SavePlace(BaseModel):
    model_config = ConfigDict(extra="forbid")

    place_id: UUID


class SavedPlacesQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    language: LanguageCode = "en"
    limit: int = Field(default=20, ge=1, le=100)
    cursor: UUID | None = None


class SavedPlaceItem(BaseModel):
    place: PlaceSummary
    saved_at: AwareDatetime


class SavedPlacesPage(BaseModel):
    items: list[SavedPlaceItem]
    next_cursor: UUID | None


T = TypeVar("T", bound=PlaceSummary)


class PlacePage(BaseModel, Generic[T]):
    items: list[T]
    next_cursor: UUID | None
    ranking_scope: Literal["catalog", "bounded_road_candidates"] = "catalog"
