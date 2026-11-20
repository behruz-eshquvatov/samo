from datetime import date, time
from decimal import Decimal
from typing import Literal, Self
from uuid import UUID

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, model_validator

from samo.modules.guests.schemas import Money
from samo.modules.platform.schemas import LanguageCode

StayKind = Literal["hotel", "hostel", "guesthouse"]
Amenity = Literal[
    "wifi", "pool", "fitness_center", "spa", "restaurant", "free_parking", "shared_kitchen"
]
MAX_NIGHTS = 90


class StaySearch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    destination_id: UUID
    kind: StayKind | None = None
    amenities: list[Amenity] = Field(default_factory=list, max_length=7)
    check_in: date | None = None
    check_out: date | None = None
    nights: int | None = Field(default=None, ge=1, le=MAX_NIGHTS)
    max_total_price: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    limit: int = Field(default=20, ge=1, le=100)
    cursor: UUID | None = None

    @property
    def stay_nights(self) -> int | None:
        if self.check_in is not None and self.check_out is not None:
            return (self.check_out - self.check_in).days
        return self.nights

    @model_validator(mode="after")
    def validate_search(self) -> Self:
        if (self.check_in is None) != (self.check_out is None):
            raise ValueError("Provide both check_in and check_out.")
        stay_nights = self.stay_nights
        if stay_nights is not None and not 1 <= stay_nights <= MAX_NIGHTS:
            raise ValueError(f"Check-out must follow check-in by 1 to {MAX_NIGHTS} nights.")
        if self.nights is not None and self.nights != stay_nights:
            raise ValueError("Nights must match the given check-in and check-out dates.")
        if (self.max_total_price is None) != (self.currency is None):
            raise ValueError("Provide max_total_price and currency together.")
        if self.max_total_price is not None and stay_nights is None:
            raise ValueError("A total price filter requires dates or nights.")
        return self


class ListingSource(BaseModel):
    name: str
    url: AnyHttpUrl
    checked_on: date


class Coordinates(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class NightlyEstimate(BaseModel):
    price: Money
    source: ListingSource
    data_status: Literal["estimated"] = "estimated"


class StaySummary(BaseModel):
    stay_id: UUID
    destination_id: UUID
    kind: StayKind
    name: str
    address: str
    coordinates: Coordinates | None
    amenities: list[Amenity]
    website_url: AnyHttpUrl | None
    nightly_estimate: NightlyEstimate | None
    availability: Literal["unknown"] = "unknown"
    check_in_time: time | None = None
    check_out_time: time | None = None


class StayDetail(StaySummary):
    language: LanguageCode
    description: str
    sources: list[ListingSource] = Field(min_length=1)


class StayResults(BaseModel):
    items: list[StaySummary]
    next_cursor: UUID | None
    check_in: date | None
    check_out: date | None
    nights: int | None
    warnings: list[str]
