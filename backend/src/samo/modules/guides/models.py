from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, func, true
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.db import Base
from samo.modules.places.models import Place


class Guide(Base):
    __tablename__ = "guides"
    __table_args__ = (CheckConstraint("version >= 1", name="ck_guides_version"),)

    id: Mapped[UUID] = mapped_column(primary_key=True)
    published: Mapped[bool] = mapped_column(server_default=true())
    version: Mapped[int] = mapped_column(server_default="1")
    place_id: Mapped[UUID] = mapped_column(ForeignKey(Place.id, ondelete="CASCADE"), index=True)
    titles: Mapped[dict] = mapped_column(JSONB)
    stories: Mapped[dict] = mapped_column(JSONB)
    sources: Mapped[list] = mapped_column(JSONB)
    radius_m: Mapped[int] = mapped_column(Integer)


class ContentCreation(Base):
    __tablename__ = "content_creations"

    resource_type: Mapped[str] = mapped_column(String(20), primary_key=True)
    resource_id: Mapped[UUID] = mapped_column(primary_key=True)
    staff_id: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ContentRevision(Base):
    __tablename__ = "content_revisions"

    resource_type: Mapped[str] = mapped_column(String(20), primary_key=True)
    resource_id: Mapped[UUID] = mapped_column(primary_key=True)
    version: Mapped[int] = mapped_column(primary_key=True)
    staff_id: Mapped[str] = mapped_column(String(100))
    previous: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
