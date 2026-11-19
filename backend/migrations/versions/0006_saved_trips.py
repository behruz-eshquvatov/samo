"""Store saved trips with stable day and stop identifiers."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0006_saved_trips"
down_revision = "0005_plan_requests"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "trips",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "guest_id",
            sa.Uuid(),
            sa.ForeignKey("guest_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("plan_request_id", sa.Uuid(), nullable=False),
        sa.Column("option_id", sa.Uuid(), nullable=False),
        sa.Column("idempotency_key", sa.String(128), nullable=False),
        sa.Column("request_fingerprint", sa.String(64), nullable=False),
        sa.Column("plan_input", JSONB(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("feasibility_status", sa.String(32), nullable=False),
        sa.Column("budget", JSONB(), nullable=False),
        sa.Column("warnings", JSONB(), nullable=False),
        sa.Column("accepted_warnings", JSONB(), nullable=False),
        sa.UniqueConstraint("guest_id", "idempotency_key", name="uq_trips_guest_key"),
        sa.UniqueConstraint("plan_request_id", "option_id", name="uq_trips_plan_option"),
        sa.CheckConstraint("version >= 1", name="ck_trips_version"),
        sa.CheckConstraint("end_date >= start_date", name="ck_trips_dates"),
    )
    op.create_index("ix_trips_guest_created", "trips", ["guest_id", "created_at", "id"])
    op.create_table(
        "trip_days",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "trip_id", sa.Uuid(), sa.ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("local_date", sa.Date(), nullable=False),
        sa.Column("destination_id", sa.Uuid(), nullable=False),
        sa.Column("overnight_stay", JSONB(none_as_null=True)),
        sa.Column("arrival_transfer", JSONB(none_as_null=True)),
        sa.UniqueConstraint("trip_id", "local_date", name="uq_trip_days_date"),
    )
    op.create_table(
        "trip_stops",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "day_id", sa.Uuid(), sa.ForeignKey("trip_days.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("place", JSONB(), nullable=False),
        sa.UniqueConstraint("day_id", "position", name="uq_trip_stops_position"),
        sa.CheckConstraint("position >= 1", name="ck_trip_stops_position"),
    )


def downgrade() -> None:
    op.drop_table("trip_stops")
    op.drop_table("trip_days")
    op.drop_table("trips")
