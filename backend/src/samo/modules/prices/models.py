from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    func,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.db import Base
from samo.modules.guests.models import GuestSession


class ProductPrice(Base):
    __tablename__ = "product_prices"
    __table_args__ = (
        CheckConstraint("price_usd >= 0", name="ck_product_prices_non_negative"),
        Index("ix_product_prices_normalized_name", "normalized_name"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(300), unique=True)
    normalized_name: Mapped[str] = mapped_column(String(300))
    price_usd: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ProductPriceInquiry(Base):
    __tablename__ = "product_price_inquiries"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'answered', 'dismissed')",
            name="ck_price_inquiries_status",
        ),
        Index("ix_price_inquiries_guest_status", "guest_id", "status", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    guest_id: Mapped[UUID] = mapped_column(
        ForeignKey(GuestSession.__table__.c.id, ondelete="CASCADE")
    )
    product_id: Mapped[UUID | None] = mapped_column(
        ForeignKey(ProductPrice.__table__.c.id, ondelete="SET NULL")
    )
    query_text: Mapped[str] = mapped_column(String(200))
    product_name: Mapped[str] = mapped_column(String(300))
    city: Mapped[str | None] = mapped_column(String(80))
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ProductPriceReport(Base):
    __tablename__ = "product_price_reports"
    __table_args__ = (
        CheckConstraint("currency IN ('USD', 'UZS')", name="ck_price_reports_currency"),
        CheckConstraint(
            "venue_type IN ('bazaar', 'supermarket', 'cafe', 'workshop', 'other')",
            name="ck_price_reports_venue_type",
        ),
        CheckConstraint(
            "quoted_price IS NOT NULL OR paid_price IS NOT NULL",
            name="ck_price_reports_has_price",
        ),
        CheckConstraint(
            "(quoted_price IS NULL OR quoted_price >= 0) AND "
            "(paid_price IS NULL OR paid_price >= 0)",
            name="ck_price_reports_non_negative",
        ),
        Index("ix_price_reports_product_created", "product_id", "created_at"),
        Index("ix_price_reports_norm_created", "normalized_name", "created_at"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    guest_id: Mapped[UUID] = mapped_column(
        ForeignKey(GuestSession.__table__.c.id, ondelete="CASCADE")
    )
    product_id: Mapped[UUID | None] = mapped_column(
        ForeignKey(ProductPrice.__table__.c.id, ondelete="SET NULL")
    )
    inquiry_id: Mapped[UUID | None] = mapped_column(
        ForeignKey(ProductPriceInquiry.__table__.c.id, ondelete="SET NULL")
    )
    product_name: Mapped[str] = mapped_column(String(300))
    normalized_name: Mapped[str] = mapped_column(String(300))
    quoted_price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    paid_price: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    currency: Mapped[str] = mapped_column(String(3))
    quoted_price_usd: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    paid_price_usd: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    city: Mapped[str | None] = mapped_column(String(80))
    venue_type: Mapped[str] = mapped_column(String(24), server_default="other")
    bought: Mapped[bool] = mapped_column(server_default=true())
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
