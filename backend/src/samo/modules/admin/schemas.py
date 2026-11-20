from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field


class AdminOverview(BaseModel):
    model_config = ConfigDict(extra="forbid")
    places_count: int
    guides_count: int
    trips_count: int
    partners_total: int
    partners_active: int
    partners_pending: int
    pending_reviews_count: int


class AdminPartnerItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    name: str
    status: str
    contact_email: str
    created_at: AwareDatetime
    venues_count: int


class AdminPartnerUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    status: Literal["active", "suspended", "pending"]
    reason: str | None = Field(default=None, max_length=500)


class TranslationFeedbackItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    guest_id: UUID
    source_language: str
    target_language: str
    correction: str
    created_at: AwareDatetime


class UsageMetrics(BaseModel):
    model_config = ConfigDict(extra="forbid")
    total_ai_requests: int
    estimated_ai_cost_usd: Decimal
    total_routing_requests: int
    active_guest_sessions: int


class AuditLogItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    actor_id: str
    actor_type: str
    action: str
    target_type: str
    target_id: str
    details: dict
    created_at: AwareDatetime


class ReviewQueueVenueItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    venue_id: UUID
    partner_id: UUID
    place_id: UUID
    place_name: str
    verification_status: str
    proposed_changes: dict | None
    created_at: AwareDatetime


class ReviewQueueOfferItem(BaseModel):
    model_config = ConfigDict(extra="forbid")
    offer_id: UUID
    venue_id: UUID
    title: str
    description: str
    discount_percent: int | None
    status: str
    is_sponsored: bool
    created_at: AwareDatetime


class ContentReviewQueue(BaseModel):
    model_config = ConfigDict(extra="forbid")
    pending_venues: list[ReviewQueueVenueItem]
    pending_offers: list[ReviewQueueOfferItem]
