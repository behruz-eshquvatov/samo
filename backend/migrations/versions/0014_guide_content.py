"""Add text guides and staff content creation records."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0014_guide_content"
down_revision = "0013_trip_metadata"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "guides",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "place_id", sa.Uuid(), sa.ForeignKey("places.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("titles", JSONB(), nullable=False),
        sa.Column("stories", JSONB(), nullable=False),
        sa.Column("sources", JSONB(), nullable=False),
        sa.Column("radius_m", sa.Integer(), nullable=False),
    )
    op.create_index("ix_guides_place_id", "guides", ["place_id"])
    op.create_table(
        "content_creations",
        sa.Column("resource_type", sa.String(20), primary_key=True),
        sa.Column("resource_id", sa.Uuid(), primary_key=True),
        sa.Column("staff_id", sa.String(100), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )


def downgrade() -> None:
    op.drop_table("content_creations")
    op.drop_table("guides")
