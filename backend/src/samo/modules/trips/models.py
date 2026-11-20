from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from samo.core.db import Base
from samo.modules.guests.models import GuestSession


class Trip(Base):
    __tablename__ = "trips"
    __table_args__ = (
        UniqueConstraint("guest_id", "idempotency_key", name="uq_trips_guest_key"),
        UniqueConstraint("plan_request_id", "option_id", name="uq_trips_plan_option"),
        CheckConstraint("version >= 1", name="ck_trips_version"),
        CheckConstraint("end_date >= start_date", name="ck_trips_dates"),
        Index("ix_trips_guest_created", "guest_id", "created_at", "id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    guest_id: Mapped[UUID] = mapped_column(
        ForeignKey(GuestSession.__table__.c.id, ondelete="CASCADE")
    )
    plan_request_id: Mapped[UUID]
    option_id: Mapped[UUID]
    idempotency_key: Mapped[str] = mapped_column(String(128))
    request_fingerprint: Mapped[str] = mapped_column(String(64))
    plan_input: Mapped[dict] = mapped_column(JSONB)
    completion: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    title: Mapped[str | None] = mapped_column(String(100))
    note: Mapped[str | None] = mapped_column(String(1000))
    version: Mapped[int]
    start_date: Mapped[date]
    end_date: Mapped[date]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    feasibility_status: Mapped[str] = mapped_column(String(32))
    budget: Mapped[dict] = mapped_column(JSONB)
    warnings: Mapped[list[str]] = mapped_column(JSONB)
    accepted_warnings: Mapped[list[str]] = mapped_column(JSONB)
    days: Mapped[list["TripDay"]] = relationship(
        order_by="TripDay.local_date",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="raise",
    )
    budget_settings: Mapped["TripBudget"] = relationship(
        cascade="all, delete-orphan", passive_deletes=True, single_parent=True, lazy="raise"
    )


class TripBudget(Base):
    __tablename__ = "trip_budgets"
    __table_args__ = (
        CheckConstraint("amount >= 0", name="ck_trip_budgets_amount"),
        CheckConstraint("currency ~ '^[A-Z]{3}$'", name="ck_trip_budgets_currency"),
        CheckConstraint("jsonb_typeof(category_caps) = 'object'", name="ck_trip_budgets_caps"),
    )

    trip_id: Mapped[UUID] = mapped_column(
        ForeignKey(Trip.__table__.c.id, ondelete="CASCADE"), primary_key=True
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    currency: Mapped[str] = mapped_column(String(3))
    category_caps: Mapped[dict[str, str]] = mapped_column(JSONB)


class TripExpense(Base):
    __tablename__ = "trip_expenses"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_trip_expenses_amount"),
        CheckConstraint("currency ~ '^[A-Z]{3}$'", name="ck_trip_expenses_currency"),
        CheckConstraint("version >= 1", name="ck_trip_expenses_version"),
        Index("ix_trip_expenses_trip_created", "trip_id", "created_at", "id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    trip_id: Mapped[UUID] = mapped_column(ForeignKey(Trip.__table__.c.id, ondelete="CASCADE"))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    currency: Mapped[str] = mapped_column(String(3))
    category: Mapped[str] = mapped_column(String(24))
    spent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    note: Mapped[str | None] = mapped_column(String(200))
    version: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class TripExpenseCreation(Base):
    __tablename__ = "trip_expense_creations"

    trip_id: Mapped[UUID] = mapped_column(
        ForeignKey(Trip.__table__.c.id, ondelete="CASCADE"), primary_key=True
    )
    idempotency_key: Mapped[str] = mapped_column(String(128), primary_key=True)
    expense_id: Mapped[UUID]
    request_fingerprint: Mapped[str] = mapped_column(String(64))


class TripDay(Base):
    __tablename__ = "trip_days"
    __table_args__ = (UniqueConstraint("trip_id", "local_date", name="uq_trip_days_date"),)

    id: Mapped[UUID] = mapped_column(primary_key=True)
    trip_id: Mapped[UUID] = mapped_column(ForeignKey(Trip.__table__.c.id, ondelete="CASCADE"))
    local_date: Mapped[date]
    destination_id: Mapped[UUID]
    overnight_stay: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    arrival_transfer: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    stops: Mapped[list["TripStop"]] = relationship(
        order_by="TripStop.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
        lazy="raise",
    )


class TripStop(Base):
    __tablename__ = "trip_stops"
    __table_args__ = (
        UniqueConstraint("day_id", "position", name="uq_trip_stops_position"),
        CheckConstraint("position >= 1", name="ck_trip_stops_position"),
        CheckConstraint(
            "status IN ('planned', 'completed', 'skipped')", name="ck_trip_stops_status"
        ),
        CheckConstraint(
            "status = 'planned' OR status_changed_at IS NOT NULL",
            name="ck_trip_stops_status_changed_at",
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    day_id: Mapped[UUID] = mapped_column(ForeignKey(TripDay.__table__.c.id, ondelete="CASCADE"))
    position: Mapped[int]
    place: Mapped[dict] = mapped_column(JSONB)
    scheduled_visit: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    status: Mapped[str] = mapped_column(String(12), server_default="planned")
    status_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class TripStopRemoval(Base):
    __tablename__ = "trip_stop_removals"

    trip_id: Mapped[UUID] = mapped_column(
        ForeignKey("trips.id", ondelete="CASCADE"), primary_key=True
    )
    stop_id: Mapped[UUID] = mapped_column(primary_key=True)
    trip_version: Mapped[int]
    snapshot: Mapped[dict] = mapped_column(JSONB)


class TripReplanApplication(Base):
    __tablename__ = "trip_replan_applications"
    __table_args__ = (
        UniqueConstraint("trip_id", "idempotency_key", name="uq_trip_replans_apply_key"),
        UniqueConstraint("trip_id", "applied_trip_version", name="uq_trip_replans_version"),
        CheckConstraint(
            "applied_trip_version = base_trip_version + 1", name="ck_trip_replans_version"
        ),
    )

    replan_id: Mapped[UUID] = mapped_column(primary_key=True)
    trip_id: Mapped[UUID] = mapped_column(ForeignKey(Trip.__table__.c.id, ondelete="CASCADE"))
    idempotency_key: Mapped[str] = mapped_column(String(128))
    base_trip_version: Mapped[int]
    applied_trip_version: Mapped[int]
    applied_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    preview: Mapped[dict] = mapped_column(JSONB)
