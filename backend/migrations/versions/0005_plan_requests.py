"""Create the durable planning queue and proposal snapshots."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0005_plan_requests"
down_revision = "0004_stay_listings"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "plan_requests",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "guest_id",
            sa.Uuid(),
            sa.ForeignKey("guest_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("idempotency_key", sa.String(128), nullable=False),
        sa.Column("payload", JSONB(), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("available_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("claim_token", sa.Uuid()),
        sa.Column("lease_expires_at", sa.DateTime(timezone=True)),
        sa.Column("result", JSONB(none_as_null=True)),
        sa.Column("error_code", sa.String(40)),
        sa.UniqueConstraint("guest_id", "idempotency_key", name="uq_plan_requests_guest_key"),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'completed', 'failed')",
            name="ck_plan_requests_status",
        ),
        sa.CheckConstraint("attempts >= 0", name="ck_plan_requests_attempts"),
        sa.CheckConstraint(
            "(status = 'running') = (claim_token IS NOT NULL) "
            "AND (status = 'running') = (lease_expires_at IS NOT NULL)",
            name="ck_plan_requests_lease",
        ),
    )
    op.create_index(
        "ix_plan_requests_queue",
        "plan_requests",
        ["available_at", "created_at", "id"],
        postgresql_where=sa.text("status IN ('queued', 'running')"),
    )


def downgrade() -> None:
    op.drop_table("plan_requests")
