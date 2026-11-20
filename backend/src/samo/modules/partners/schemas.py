from datetime import date
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field


class PartnerProfile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    name: str
    status: str
    contact_email: str
    created_at: AwareDatetime


class PartnerStaffInfo(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    partner_id: UUID
    email: str
    name: str
    role: str


class PartnerMe(BaseModel):
    model_config = ConfigDict(extra="forbid")
    staff: PartnerStaffInfo
    partner: PartnerProfile


class PartnerVenueSummary(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    partner_id: UUID
    place_id: UUID
    name: str
    destination_id: UUID
    category: str
    verification_status: str
    created_at: AwareDatetime


class PartnerVenueDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    partner_id: UUID
    place_id: UUID
    name: str
    description: str | None = None
    address: str | None = None
    verification_status: str
    proposed_changes: dict | None = None
    menu: dict | None = None
    created_at: AwareDatetime


class VenueProposeChanges(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    proposed_name: str | None = Field(default=None, min_length=1, max_length=200)
    proposed_description: str | None = Field(default=None, min_length=1, max_length=2000)
    proposed_hours: dict | None = None
    proposed_phone: str | None = Field(default=None, min_length=1, max_length=50)
    notes: str | None = Field(default=None, max_length=500)


class PartnerOfferCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=1000)
    discount_percent: int | None = Field(default=None, ge=1, le=100)
    promo_code: str | None = Field(default=None, min_length=1, max_length=50)
    terms: str | None = Field(default=None, max_length=1000)
    valid_from: AwareDatetime
    valid_through: AwareDatetime
    is_sponsored: bool = False
    sponsorship_disclosure: str | None = Field(default="Sponsored promotion", max_length=200)


class PartnerOfferUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, min_length=1, max_length=1000)
    discount_percent: int | None = Field(default=None, ge=1, le=100)
    promo_code: str | None = Field(default=None, min_length=1, max_length=50)
    terms: str | None = Field(default=None, max_length=1000)
    valid_from: AwareDatetime | None = None
    valid_through: AwareDatetime | None = None
    status: Literal["draft", "pending_review", "active", "rejected", "expired"] | None = None


class PartnerOfferDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    venue_id: UUID
    title: str
    description: str
    discount_percent: int | None
    promo_code: str | None
    terms: str | None
    valid_from: AwareDatetime
    valid_through: AwareDatetime
    status: str
    is_sponsored: bool
    sponsorship_disclosure: str | None
    created_at: AwareDatetime


class VenueMenuUpsert(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dishes: dict[str, dict]
    provenance_notes: str | None = Field(default=None, max_length=500)


class DailyAnalytics(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: date
    impressions: int
    referrals: int
    conversions: int


class VenueAnalytics(BaseModel):
    model_config = ConfigDict(extra="forbid")
    venue_id: UUID
    total_impressions: int
    total_referrals: int
    total_conversions: int
    daily: list[DailyAnalytics]


class SubscriptionDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    partner_id: UUID
    venue_id: UUID
    plan: str
    status: str
    current_period_start: AwareDatetime
    current_period_end: AwareDatetime
    cancel_at_period_end: bool


class CheckoutSessionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    plan: Literal["standard", "premium", "enterprise"] = "standard"
    success_url: str = Field(min_length=1, max_length=1000)
    cancel_url: str = Field(min_length=1, max_length=1000)


class CheckoutSessionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: str
    checkout_url: str


class InvoiceDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    invoice_number: str
    amount: Decimal
    currency: str
    status: str
    hosted_invoice_url: str | None = None
    pdf_url: str | None = None
    paid_at: AwareDatetime | None = None
    created_at: AwareDatetime


class PortalSessionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    portal_url: str
