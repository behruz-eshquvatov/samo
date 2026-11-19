"""Track progress on existing and new trip stops."""

import sqlalchemy as sa
from alembic import op

revision = "0007_trip_stop_progress"
down_revision = "0006_saved_trips"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "trip_stops",
        sa.Column("status", sa.String(12), server_default="planned", nullable=False),
    )
    op.add_column("trip_stops", sa.Column("status_changed_at", sa.DateTime(timezone=True)))
    op.create_check_constraint(
        "ck_trip_stops_status", "trip_stops", "status IN ('planned', 'completed', 'skipped')"
    )
    op.create_check_constraint(
        "ck_trip_stops_status_changed_at",
        "trip_stops",
        "status = 'planned' OR status_changed_at IS NOT NULL",
    )


def downgrade() -> None:
    op.drop_constraint("ck_trip_stops_status_changed_at", "trip_stops", type_="check")
    op.drop_constraint("ck_trip_stops_status", "trip_stops", type_="check")
    op.drop_column("trip_stops", "status_changed_at")
    op.drop_column("trip_stops", "status")
