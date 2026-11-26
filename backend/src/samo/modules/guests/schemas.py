from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from samo.modules.platform.schemas import LanguageCode

Token = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{43}$")]
Preference = Annotated[str, Field(min_length=1, max_length=40)]


class RefreshSession(BaseModel):
    model_config = ConfigDict(extra="forbid")

    refresh_token: Token


class GuestCredentials(BaseModel):
    guest_id: UUID
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"
    access_expires_at: datetime
    expires_at: datetime


class GuestMetadata(BaseModel):
    guest_id: UUID
    created_at: datetime
    expires_at: datetime
    has_onboarding: bool


class Money(BaseModel):
    model_config = ConfigDict(extra="forbid")

    amount: Decimal = Field(ge=0, max_digits=14, decimal_places=2)
    currency: str = Field(pattern=r"^[A-Z]{3}$")


class TripContext(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    language: LanguageCode
    name: str | None = Field(default=None, max_length=120)
    origin_country: str | None = Field(default=None, pattern=r"^[A-Z]{2}$")
    purpose: Preference | None = None
    arrival_date: date | None = None
    departure_date: date | None = None
    duration_days: int | None = Field(default=None, ge=1)
    starting_destination_id: UUID
    budget: Money
    interests: list[Preference] = Field(default_factory=list, max_length=20)
    excluded_place_categories: list[Preference] = Field(default_factory=list, max_length=20)
    excluded_transport_modes: list[Preference] = Field(default_factory=list, max_length=20)
    dietary_preferences: list[Preference] = Field(default_factory=list, max_length=20)
    pace: Literal["relaxed", "moderate", "fast"] = "moderate"
    personalization_enabled: bool = False

    @model_validator(mode="after")
    def validate_trip_length(self) -> Self:
        if self.arrival_date is None and self.departure_date is None:
            if self.duration_days is None:
                raise ValueError("Provide trip dates or a duration.")
            return self
        if self.arrival_date is None or self.departure_date is None:
            raise ValueError("Provide both arrival and departure dates.")
        days = (self.departure_date - self.arrival_date).days + 1
        if days < 1:
            raise ValueError("Departure cannot precede arrival.")
        if self.duration_days is not None and self.duration_days != days:
            raise ValueError("Duration must match the number of calendar days in the date range.")
        return self


class OnboardingInput(TripContext):
    nickname: str | None = Field(default=None, min_length=1, max_length=60)
    clear_personalization_signals: bool = False
