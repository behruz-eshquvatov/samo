from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

PriceCurrency = Literal["USD", "UZS"]
VenueType = Literal["bazaar", "supermarket", "cafe", "workshop", "other"]
InquiryStatus = Literal["pending", "answered", "dismissed"]


class CommunityPriceStats(BaseModel):
    report_count: int
    median_paid_usd: Decimal | None = None
    approx_median_paid_uzs: int | None = None
    min_paid_usd: Decimal | None = None
    max_paid_usd: Decimal | None = None
    median_quoted_usd: Decimal | None = None
    approx_median_quoted_uzs: int | None = None


class ProductPriceItem(BaseModel):
    product_id: UUID
    product: str
    price_usd: Decimal
    approx_price_uzs: int
    community: CommunityPriceStats | None = None


class ProductPriceSearchResponse(BaseModel):
    items: list[ProductPriceItem]
    total: int
    usd_to_uzs: int


class PriceInquiryCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query_text: str = Field(min_length=1, max_length=200)
    product_id: UUID | None = None
    product_name: str | None = Field(default=None, min_length=1, max_length=300)
    city: str | None = Field(default=None, max_length=80)


class PriceInquiryView(BaseModel):
    inquiry_id: UUID
    product_id: UUID | None
    query_text: str
    product_name: str
    city: str | None
    status: InquiryStatus
    created_at: datetime
    answered_at: datetime | None


class PriceInquiryList(BaseModel):
    items: list[PriceInquiryView]


class PriceReportCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: UUID | None = None
    inquiry_id: UUID | None = None
    product_name: str = Field(min_length=1, max_length=300)
    quoted_price: Decimal | None = Field(default=None, ge=0)
    paid_price: Decimal | None = Field(default=None, ge=0)
    currency: PriceCurrency = "UZS"
    city: str | None = Field(default=None, max_length=80)
    venue_type: VenueType = "other"
    bought: bool = True

    @model_validator(mode="after")
    def require_at_least_one_price(self) -> "PriceReportCreate":
        if self.quoted_price is None and self.paid_price is None:
            raise ValueError("Provide quoted_price, paid_price, or both.")
        return self


class PriceReportView(BaseModel):
    report_id: UUID
    product_id: UUID | None
    inquiry_id: UUID | None
    product_name: str
    quoted_price: Decimal | None
    paid_price: Decimal | None
    currency: PriceCurrency
    quoted_price_usd: Decimal | None
    paid_price_usd: Decimal | None
    city: str | None
    venue_type: VenueType
    bought: bool
    created_at: datetime
