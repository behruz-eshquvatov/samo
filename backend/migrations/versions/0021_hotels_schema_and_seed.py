"""Remove kind and descriptions from stay_listings, add ratings, and seed 200 Uzbekistan hotels."""

import json
from decimal import Decimal
from pathlib import Path
from uuid import UUID

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0021_hotels_schema_and_seed"
down_revision = "0020_editorial_catalog"
branch_labels = None
depends_on = None

SEED_PATH = Path(__file__).resolve().parents[2] / "src" / "samo" / "modules" / "stays" / "hotels_seed.json"


def upgrade() -> None:
    op.drop_constraint("ck_stay_listings_kind", "stay_listings", type_="check")
    op.drop_column("stay_listings", "kind")
    op.drop_column("stay_listings", "descriptions")

    op.add_column("stay_listings", sa.Column("review_score", sa.Float(), nullable=True))
    op.add_column(
        "stay_listings",
        sa.Column("review_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "stay_listings",
        sa.Column(
            "review_sources",
            JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
    )

    stays = sa.table(
        "stay_listings",
        sa.column("id", sa.Uuid()),
        sa.column("destination_id", sa.Uuid()),
        sa.column("name", sa.String(160)),
        sa.column("address", sa.String(240)),
        sa.column("lat", sa.Float()),
        sa.column("lon", sa.Float()),
        sa.column("amenities", JSONB()),
        sa.column("website_url", sa.Text()),
        sa.column("sources", JSONB()),
        sa.column("nightly_amount", sa.Numeric(14, 2)),
        sa.column("currency", sa.String(3)),
        sa.column("price_source", JSONB(none_as_null=True)),
        sa.column("review_score", sa.Float()),
        sa.column("review_count", sa.Integer()),
        sa.column("review_sources", JSONB()),
    )

    op.execute(sa.text("DELETE FROM stay_listings"))

    rows = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    for row in rows:
        values = {
            "id": UUID(row["id"]),
            "destination_id": UUID(row["destination_id"]),
            "name": row["name"],
            "address": row["address"],
            "lat": row["lat"],
            "lon": row["lon"],
            "amenities": sa.cast(
                op.inline_literal(json.dumps(row["amenities"], ensure_ascii=False)), JSONB
            ),
            "website_url": row["website_url"],
            "sources": sa.cast(
                op.inline_literal(json.dumps(row["sources"], ensure_ascii=False)), JSONB
            ),
            "nightly_amount": Decimal(row["nightly_amount"]) if row["nightly_amount"] is not None else None,
            "currency": row["currency"],
            "price_source": sa.cast(
                op.inline_literal(json.dumps(row["price_source"], ensure_ascii=False)), JSONB
            )
            if row["price_source"] is not None
            else None,
            "review_score": row["review_score"],
            "review_count": row["review_count"],
            "review_sources": sa.cast(
                op.inline_literal(json.dumps(row["review_sources"], ensure_ascii=False)), JSONB
            ),
        }
        op.execute(stays.insert().values(**values))


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM stay_listings"))
    op.drop_column("stay_listings", "review_sources")
    op.drop_column("stay_listings", "review_count")
    op.drop_column("stay_listings", "review_score")
    op.add_column(
        "stay_listings",
        sa.Column("descriptions", JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
    )
    op.add_column(
        "stay_listings",
        sa.Column("kind", sa.String(16), nullable=False, server_default="hotel"),
    )
    op.create_check_constraint(
        "ck_stay_listings_kind", "stay_listings", "kind IN ('hotel', 'hostel', 'guesthouse')"
    )
