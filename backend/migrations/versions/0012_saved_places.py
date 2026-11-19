"""Store saved catalog places per guest."""

import sqlalchemy as sa
from alembic import op

revision = "0012_saved_places"
down_revision = "0011_trip_expenses"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "saved_places",
        sa.Column(
            "guest_id",
            sa.Uuid(),
            sa.ForeignKey("guest_sessions.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "place_id", sa.Uuid(), sa.ForeignKey("places.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("saved_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_saved_places_guest_saved", "saved_places", ["guest_id", "saved_at", "place_id"]
    )
    op.create_index("ix_saved_places_place", "saved_places", ["place_id"])


def downgrade() -> None:
    op.drop_table("saved_places")
