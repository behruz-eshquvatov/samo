from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import DateTime, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.db import Base


class TransportDisruption(Base):
    __tablename__ = "transport_disruptions"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    operator: Mapped[str] = mapped_column(String(100))
    service_number: Mapped[str | None] = mapped_column(String(50), nullable=True)
    mode: Mapped[str] = mapped_column(String(20))
    severity: Mapped[str] = mapped_column(String(20))
    summary: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(String(2000))
    valid_from: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    valid_through: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    source: Mapped[dict] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
