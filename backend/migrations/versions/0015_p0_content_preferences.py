"""Add content revisions and opt-in recommendation signals."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0015_p0_content_preferences"
down_revision = "0014_guide_content"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("places", "guides"):
        op.add_column(
            table, sa.Column("published", sa.Boolean(), server_default=sa.true(), nullable=False)
        )
        op.add_column(table, sa.Column("version", sa.Integer(), server_default="1", nullable=False))
        op.create_check_constraint(f"ck_{table}_version", table, "version >= 1")
    op.create_table(
        "content_revisions",
        sa.Column("resource_type", sa.String(20), primary_key=True),
        sa.Column("resource_id", sa.Uuid(), primary_key=True),
        sa.Column("version", sa.Integer(), primary_key=True),
        sa.Column("staff_id", sa.String(100), nullable=False),
        sa.Column("previous", JSONB(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_table(
        "recommendation_events",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column(
            "guest_id",
            sa.Uuid(),
            sa.ForeignKey("guest_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "place_id", sa.Uuid(), sa.ForeignKey("places.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("event_type", sa.String(32), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "event_type IN ('place_viewed', 'place_saved', 'recommendation_clicked', "
            "'recommendation_dismissed', 'place_added_to_trip', 'trip_stop_skipped')",
            name="ck_recommendation_event_type",
        ),
    )
    op.create_index(
        "ix_recommendation_events_guest_time",
        "recommendation_events",
        ["guest_id", "created_at", "id"],
    )


def downgrade() -> None:
    op.drop_table("recommendation_events")
    op.drop_table("content_revisions")
    for table in ("guides", "places"):
        op.drop_constraint(f"ck_{table}_version", table, type_="check")
        op.drop_column(table, "version")
        op.drop_column(table, "published")
