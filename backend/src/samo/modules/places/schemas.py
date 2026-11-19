from datetime import date, time
from decimal import Decimal
from typing import Generic, Literal, Self, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from samo.modules.platform.schemas import LanguageCode

CategoryCode = Literal["market", "religious_site", "restaurant", "landmark"]


class PlaceCategory(BaseModel):
    code: CategoryCode
    names: dict[LanguageCode, str]


class PlaceFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    destination_id: UUID | None = None
    category: CategoryCode | None = None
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


class PlaceSummary(BaseModel):
    place_id: UUID
    destination_id: UUID
    category: CategoryCode
    name: str
    coordinates: Coordinates
    location_source: Source
    wheelchair_accessible: bool | None
    accessibility_source: Source | None
    price_range: PriceRange | None
    dishes: dict[str, Source]
    is_partner: Literal[False] = False
    is_sponsored: Literal[False] = False


class NearbyPlace(PlaceSummary):
    distance_m: float


class OpeningHours(BaseModel):
    opens_at: time
    closes_at: time
    timezone: Literal["Asia/Tashkent"] = "Asia/Tashkent"
    source: Source


class PlaceDetail(PlaceSummary):
    description: str
    identity_source: Source
    opening_hours: OpeningHours | None


T = TypeVar("T", bound=PlaceSummary)


class PlacePage(BaseModel, Generic[T]):
    items: list[T]
    next_cursor: UUID | None
