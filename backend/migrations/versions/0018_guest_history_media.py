"""Add assistant history, device registrations and uploaded content."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0018_guest_history_media"
down_revision = "0017_p2_partner_operations"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "assistant_conversations",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "guest_id",
            sa.Uuid(),
            sa.ForeignKey("guest_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("turns", JSONB, nullable=False),
    )
    op.create_index("ix_assistant_conversations_guest_id", "assistant_conversations", ["guest_id"])
    op.create_table(
        "push_devices",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "guest_id",
            sa.Uuid(),
            sa.ForeignKey("guest_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("provider", sa.String(10), nullable=False),
        sa.Column("platform", sa.String(10), nullable=False),
        sa.Column("token", sa.String(512), nullable=False),
        sa.Column("app_version", sa.String(40)),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("provider", "token", name="uq_push_device_provider_token"),
    )
    op.create_index("ix_push_devices_guest_id", "push_devices", ["guest_id"])
    op.create_table(
        "media_assets",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("guide_id", sa.Uuid(), sa.ForeignKey("guides.id", ondelete="CASCADE")),
        sa.Column("language", sa.String(2)),
        sa.Column("destination_id", sa.Uuid()),
        sa.Column("version", sa.String(40)),
        sa.Column("format", sa.String(3), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("content", sa.LargeBinary(), nullable=False),
        sa.Column(
            "uploaded_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("guide_id", "language", name="uq_media_guide_language"),
        sa.UniqueConstraint("destination_id", "version", name="uq_media_destination_version"),
        sa.CheckConstraint(
            "(guide_id IS NOT NULL AND language IS NOT NULL AND destination_id IS NULL "
            "AND version IS NULL AND format IN ('mp3', 'ogg', 'wav')) OR "
            "(guide_id IS NULL AND language IS NULL AND destination_id IS NOT NULL "
            "AND version IS NOT NULL AND format = 'zip')",
            name="ck_media_asset_kind",
        ),
    )


def downgrade() -> None:
    op.drop_table("media_assets")
    op.drop_table("push_devices")
    op.drop_table("assistant_conversations")
