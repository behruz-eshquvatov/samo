from datetime import datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from samo.core.db import Base
from samo.modules.guests.models import GuestSession


class PlanRequest(Base):
    __tablename__ = "plan_requests"
    __table_args__ = (
        UniqueConstraint(
            "guest_id", "kind", "idempotency_key", name="uq_plan_requests_guest_kind_key"
        ),
        CheckConstraint("kind IN ('plan', 'replan')", name="ck_plan_requests_kind"),
        CheckConstraint(
            "status IN ('queued', 'running', 'completed', 'failed')",
            name="ck_plan_requests_status",
        ),
        CheckConstraint("attempts >= 0", name="ck_plan_requests_attempts"),
        CheckConstraint(
            "(status = 'running') = (claim_token IS NOT NULL) "
            "AND (status = 'running') = (lease_expires_at IS NOT NULL)",
            name="ck_plan_requests_lease",
        ),
        Index(
            "ix_plan_requests_queue",
            "available_at",
            "created_at",
            "id",
            postgresql_where=text("status IN ('queued', 'running')"),
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    guest_id: Mapped[UUID] = mapped_column(
        ForeignKey(GuestSession.__table__.c.id, ondelete="CASCADE")
    )
    idempotency_key: Mapped[str] = mapped_column(String(128))
    kind: Mapped[str] = mapped_column(String(12), server_default="plan")
    payload: Mapped[dict] = mapped_column(JSONB)
    status: Mapped[str] = mapped_column(String(12))
    attempts: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    available_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    claim_token: Mapped[UUID | None]
    lease_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    result: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    error_code: Mapped[str | None] = mapped_column(String(40))
