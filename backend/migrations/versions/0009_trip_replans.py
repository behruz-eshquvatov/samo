"""Queue replans and retain a record of applied changes."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0009_trip_replans"
down_revision = "0008_trip_budgets"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "plan_requests", sa.Column("kind", sa.String(12), server_default="plan", nullable=False)
    )
    op.create_check_constraint(
        "ck_plan_requests_kind", "plan_requests", "kind IN ('plan', 'replan')"
    )
    op.create_unique_constraint(
        "uq_plan_requests_guest_kind_key", "plan_requests", ["guest_id", "kind", "idempotency_key"]
    )
    op.drop_constraint("uq_plan_requests_guest_key", "plan_requests", type_="unique")
    op.create_table(
        "trip_replan_applications",
        sa.Column("replan_id", sa.Uuid(), primary_key=True),
        sa.Column(
            "trip_id", sa.Uuid(), sa.ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("idempotency_key", sa.String(128), nullable=False),
        sa.Column("base_trip_version", sa.Integer(), nullable=False),
        sa.Column("applied_trip_version", sa.Integer(), nullable=False),
        sa.Column("applied_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("preview", JSONB(), nullable=False),
        sa.UniqueConstraint("trip_id", "idempotency_key", name="uq_trip_replans_apply_key"),
        sa.UniqueConstraint("trip_id", "applied_trip_version", name="uq_trip_replans_version"),
        sa.CheckConstraint(
            "applied_trip_version = base_trip_version + 1", name="ck_trip_replans_version"
        ),
    )


def downgrade() -> None:
    op.drop_table("trip_replan_applications")
    op.execute("DELETE FROM plan_requests WHERE kind = 'replan'")
    op.create_unique_constraint(
        "uq_plan_requests_guest_key", "plan_requests", ["guest_id", "idempotency_key"]
    )
    op.drop_constraint("uq_plan_requests_guest_kind_key", "plan_requests", type_="unique")
    op.drop_constraint("ck_plan_requests_kind", "plan_requests", type_="check")
    op.drop_column("plan_requests", "kind")
