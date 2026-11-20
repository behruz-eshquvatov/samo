"""Add transport stations, local experiences and queued place imports."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0020_editorial_catalog"
down_revision = "0019_place_photos"
branch_labels = None
depends_on = None


def upgrade() -> None:
    for table in ("transport_stations", "experiences"):
        columns = [
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("destination_id", sa.Uuid(), nullable=False),
            sa.Column("published", sa.Boolean(), nullable=False),
            sa.Column("details", JSONB, nullable=False),
        ]
        if table == "transport_stations":
            columns.append(sa.Column("kind", sa.String(10), nullable=False))
        op.create_table(table, *columns)
        op.create_index(f"ix_{table}_destination_id", table, ["destination_id"])
    op.create_table(
        "place_imports",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("staff_id", sa.String(100), nullable=False),
        sa.Column("request_key", sa.String(120), nullable=False),
        sa.Column("digest", sa.String(64), nullable=False),
        sa.Column("license", sa.String(240), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("entries", JSONB, nullable=False),
        sa.Column("report", JSONB, nullable=False),
        sa.UniqueConstraint("staff_id", "request_key", name="uq_place_import_staff_key"),
    )
    op.create_index("ix_place_imports_status", "place_imports", ["status"])


def downgrade() -> None:
    for table in ("place_imports", "experiences", "transport_stations"):
        op.drop_table(table)
