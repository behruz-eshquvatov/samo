"""Store local trip completion, removal history, feedback, and consent."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0016_p1_local_workflows"
down_revision = "0015_p0_content_preferences"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("trips", sa.Column("completion", JSONB(none_as_null=True)))
    op.add_column("guest_sessions", sa.Column("consents", JSONB(none_as_null=True)))
    op.add_column("guest_sessions", sa.Column("notification_state", JSONB(none_as_null=True)))
    op.create_table(
        "trip_stop_removals",
        sa.Column(
            "trip_id", sa.Uuid(), sa.ForeignKey("trips.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("stop_id", sa.Uuid(), primary_key=True),
        sa.Column("trip_version", sa.Integer(), nullable=False),
        sa.Column("snapshot", JSONB(), nullable=False),
    )
    op.create_table(
        "guest_feedback",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "guest_id",
            sa.Uuid(),
            sa.ForeignKey("guest_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("kind", sa.String(20), nullable=False),
        sa.Column("payload", JSONB(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_guest_feedback_guest_id", "guest_feedback", ["guest_id"])


def downgrade() -> None:
    op.drop_table("guest_feedback")
    op.drop_table("trip_stop_removals")
    op.drop_column("guest_sessions", "notification_state")
    op.drop_column("guest_sessions", "consents")
    op.drop_column("trips", "completion")
