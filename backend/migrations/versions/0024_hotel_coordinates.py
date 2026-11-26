"""Populate lat/lon coordinates for all seeded stay_listings."""

import json
from pathlib import Path
from uuid import UUID

import sqlalchemy as sa
from alembic import op

revision = "0024_hotel_coordinates"
down_revision = "0023_seed_top_place_photos"
branch_labels = None
depends_on = None

SEED_PATH = (
    Path(__file__).resolve().parents[2]
    / "src"
    / "samo"
    / "modules"
    / "stays"
    / "hotels_seed.json"
)


def upgrade() -> None:
    rows = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    conn = op.get_bind()
    stmt = sa.text("UPDATE stay_listings SET lat = :lat, lon = :lon WHERE id = :id")
    for row in rows:
        if row.get("lat") is not None and row.get("lon") is not None:
            conn.execute(
                stmt,
                {
                    "id": UUID(row["id"]),
                    "lat": row["lat"],
                    "lon": row["lon"],
                },
            )


def downgrade() -> None:
    op.execute(sa.text("UPDATE stay_listings SET lat = NULL, lon = NULL"))
