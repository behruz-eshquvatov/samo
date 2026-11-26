"""Add product_prices table and seed from products_prices_usd.csv."""

from pathlib import Path

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import insert

from samo.modules.prices.service import parse_product_prices_csv

revision = "0024_product_prices"
down_revision = "0023_seed_top_place_photos"
branch_labels = None
depends_on = None

SEED_CSV = Path(__file__).resolve().parents[2] / "data" / "products_prices_usd.csv"


def upgrade() -> None:
    product_prices = op.create_table(
        "product_prices",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(300), nullable=False, unique=True),
        sa.Column("normalized_name", sa.String(300), nullable=False),
        sa.Column("price_usd", sa.Numeric(12, 2), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("price_usd >= 0", name="ck_product_prices_non_negative"),
    )
    op.create_index(
        "ix_product_prices_normalized_name", "product_prices", ["normalized_name"]
    )

    rows = parse_product_prices_csv(SEED_CSV)
    if rows:
        conn = op.get_bind()
        for start in range(0, len(rows), 250):
            batch = rows[start : start + 250]
            stmt = insert(product_prices).values(batch).on_conflict_do_nothing()
            conn.execute(stmt)


def downgrade() -> None:
    op.drop_index("ix_product_prices_normalized_name", table_name="product_prices")
    op.drop_table("product_prices")
