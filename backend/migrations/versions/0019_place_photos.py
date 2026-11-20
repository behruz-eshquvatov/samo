"""Add staff-managed photo galleries for places."""

import sqlalchemy as sa
from alembic import op

revision = "0019_place_photos"
down_revision = "0018_guest_history_media"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "place_photos",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "place_id", sa.Uuid(), sa.ForeignKey("places.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("author", sa.String(160), nullable=False),
        sa.Column("license", sa.String(240), nullable=False),
        sa.Column("caption", sa.String(500)),
        sa.Column("is_cover", sa.Boolean(), nullable=False),
        sa.Column("content_type", sa.String(20), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_place_photos_place_id", "place_photos", ["place_id"])
    op.create_index(
        "uq_place_photo_cover",
        "place_photos",
        ["place_id"],
        unique=True,
        postgresql_where=sa.text("is_cover"),
    )


def downgrade() -> None:
    op.drop_table("place_photos")
