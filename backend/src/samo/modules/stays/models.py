from decimal import Decimal
from uuid import UUID

from sqlalchemy import CheckConstraint, Float, Index, Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.db import Base


class StayListing(Base):
    __tablename__ = "stay_listings"
    __table_args__ = (
        CheckConstraint(
            "(lat IS NULL AND lon IS NULL) OR "
            "(lat IS NOT NULL AND lon IS NOT NULL AND lat BETWEEN -90 AND 90 "
            "AND lon BETWEEN -180 AND 180)",
            name="ck_stay_listings_coordinates",
        ),
        CheckConstraint(
            "(nightly_amount IS NULL AND currency IS NULL AND price_source IS NULL) OR "
            "(nightly_amount IS NOT NULL AND nightly_amount >= 0 AND currency IS NOT NULL "
            "AND currency ~ '^[A-Z]{3}$' AND price_source IS NOT NULL)",
            name="ck_stay_listings_price",
        ),
        Index("ix_stay_listings_destination", "destination_id", "id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    destination_id: Mapped[UUID]
    name: Mapped[str] = mapped_column(String(160))
    address: Mapped[str] = mapped_column(String(240))
    lat: Mapped[float | None] = mapped_column(Float)
    lon: Mapped[float | None] = mapped_column(Float)
    amenities: Mapped[list[str]] = mapped_column(JSONB)
    website_url: Mapped[str | None] = mapped_column(Text)
    sources: Mapped[list[dict]] = mapped_column(JSONB)
    nightly_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    currency: Mapped[str | None] = mapped_column(String(3))
    price_source: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    review_score: Mapped[float | None] = mapped_column(Float)
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    review_sources: Mapped[list[str]] = mapped_column(JSONB, default=list)
