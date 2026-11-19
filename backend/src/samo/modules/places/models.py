from datetime import datetime
from decimal import Decimal
from uuid import UUID

from geoalchemy2 import Geography
from geoalchemy2.elements import WKBElement
from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Numeric, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.db import Base
from samo.modules.guests.models import GuestSession


class Place(Base):
    __tablename__ = "places"
    __table_args__ = (
        CheckConstraint(
            "category IN ('market', 'religious_site', 'restaurant', 'landmark', 'museum')",
            name="ck_places_category",
        ),
        CheckConstraint(
            "(wheelchair_accessible IS NULL) = (accessibility_source IS NULL)",
            name="ck_places_accessibility_source",
        ),
        CheckConstraint(
            "(price_min IS NULL AND price_max IS NULL AND currency IS NULL "
            "AND price_source IS NULL) OR "
            "(price_min IS NOT NULL AND price_max IS NOT NULL AND currency IS NOT NULL "
            "AND price_source IS NOT NULL "
            "AND price_min >= 0 AND price_max >= price_min AND currency ~ '^[A-Z]{3}$')",
            name="ck_places_price_range",
        ),
        Index("ix_places_location", "location", postgresql_using="gist"),
        Index("ix_places_destination_category", "destination_id", "category"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    destination_id: Mapped[UUID]
    category: Mapped[str] = mapped_column(String(32))
    names: Mapped[dict] = mapped_column(JSONB)
    descriptions: Mapped[dict] = mapped_column(JSONB)
    location: Mapped[WKBElement] = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False)
    )
    identity_source: Mapped[dict] = mapped_column(JSONB)
    location_source: Mapped[dict] = mapped_column(JSONB)
    opening_hours: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    dishes: Mapped[dict] = mapped_column(JSONB)
    wheelchair_accessible: Mapped[bool | None]
    accessibility_source: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    price_min: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    price_max: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    currency: Mapped[str | None] = mapped_column(String(3))
    price_source: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))


class SavedPlace(Base):
    __tablename__ = "saved_places"
    __table_args__ = (
        Index("ix_saved_places_guest_saved", "guest_id", "saved_at", "place_id"),
        Index("ix_saved_places_place", "place_id"),
    )

    guest_id: Mapped[UUID] = mapped_column(
        ForeignKey(GuestSession.__table__.c.id, ondelete="CASCADE"), primary_key=True
    )
    place_id: Mapped[UUID] = mapped_column(
        ForeignKey(Place.__table__.c.id, ondelete="CASCADE"), primary_key=True
    )
    saved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
