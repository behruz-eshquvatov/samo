"""Add tags column to places and seed 100 top Tashkent & Samarkand places."""

import json
from decimal import Decimal
from pathlib import Path
from uuid import UUID

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0022_top_places_tags_and_seed"
down_revision = "0021_hotels_schema_and_seed"
branch_labels = None
depends_on = None

SEED_PATH = (
    Path(__file__).resolve().parents[2]
    / "src"
    / "samo"
    / "modules"
    / "places"
    / "top_places_seed.json"
)

IDENTITY_SRC = {
    "name": "Uzbekistan Top Places Dataset",
    "url": "https://www.openstreetmap.org",
    "checked_on": "2026-11-26",
    "data_status": "verified",
}
PRICE_SRC = {
    "name": "CBU / Published 2026 Rate",
    "url": "https://cbu.uz",
    "checked_on": "2026-11-26",
    "data_status": "estimated",
}


def upgrade() -> None:
    op.add_column(
        "places",
        sa.Column(
            "tags",
            JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )

    rows = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    stmt = sa.text(
        """
        INSERT INTO places (
            id, published, version, destination_id, category, tags,
            names, descriptions, location, identity_source, location_source,
            dishes, price_min, price_max, currency, price_source
        ) VALUES (
            :id, true, 1, :destination_id, :category, CAST(:tags AS jsonb),
            CAST(:names AS jsonb), CAST(:descriptions AS jsonb),
            ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
            CAST(:identity_source AS jsonb), CAST(:location_source AS jsonb),
            '{}'::jsonb, :price_min, :price_max, :currency, CAST(:price_source AS jsonb)
        )
        ON CONFLICT (id) DO UPDATE SET
            published = EXCLUDED.published,
            destination_id = EXCLUDED.destination_id,
            category = EXCLUDED.category,
            tags = EXCLUDED.tags,
            names = EXCLUDED.names,
            descriptions = EXCLUDED.descriptions,
            location = EXCLUDED.location,
            price_min = EXCLUDED.price_min,
            price_max = EXCLUDED.price_max,
            currency = EXCLUDED.currency,
            price_source = EXCLUDED.price_source
        """
    )

    conn = op.get_bind()
    for row in rows:
        price = Decimal(row["price_min"])
        conn.execute(
            stmt,
            {
                "id": UUID(row["id"]),
                "destination_id": UUID(row["destination_id"]),
                "category": row["category"],
                "tags": json.dumps(row["tags"], ensure_ascii=False),
                "names": json.dumps(row["names"], ensure_ascii=False),
                "descriptions": json.dumps(row["descriptions"], ensure_ascii=False),
                "lon": row["lon"],
                "lat": row["lat"],
                "identity_source": json.dumps(IDENTITY_SRC),
                "location_source": json.dumps(IDENTITY_SRC),
                "price_min": price,
                "price_max": price,
                "currency": row["currency"],
                "price_source": json.dumps(PRICE_SRC),
            },
        )


def downgrade() -> None:
    rows = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    ids = [UUID(row["id"]) for row in rows]
    op.get_bind().execute(
        sa.text("DELETE FROM places WHERE id = ANY(:ids)"),
        {"ids": ids},
    )
    op.drop_column("places", "tags")
