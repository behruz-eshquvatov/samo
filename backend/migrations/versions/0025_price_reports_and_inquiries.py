"""Add product_price_inquiries and product_price_reports tables."""

import sqlalchemy as sa
from alembic import op

revision = "0025_price_reports_and_inquiries"
down_revision = "0024_product_prices"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "product_price_inquiries",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "guest_id",
            sa.Uuid(),
            sa.ForeignKey("guest_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "product_id",
            sa.Uuid(),
            sa.ForeignKey("product_prices.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("query_text", sa.String(200), nullable=False),
        sa.Column("product_name", sa.String(300), nullable=False),
        sa.Column("city", sa.String(80), nullable=True),
        sa.Column("status", sa.String(16), server_default="pending", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('pending', 'answered', 'dismissed')",
            name="ck_price_inquiries_status",
        ),
    )
    op.create_index(
        "ix_price_inquiries_guest_status",
        "product_price_inquiries",
        ["guest_id", "status", "created_at"],
    )

    op.create_table(
        "product_price_reports",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "guest_id",
            sa.Uuid(),
            sa.ForeignKey("guest_sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "product_id",
            sa.Uuid(),
            sa.ForeignKey("product_prices.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "inquiry_id",
            sa.Uuid(),
            sa.ForeignKey("product_price_inquiries.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("product_name", sa.String(300), nullable=False),
        sa.Column("normalized_name", sa.String(300), nullable=False),
        sa.Column("quoted_price", sa.Numeric(14, 2), nullable=True),
        sa.Column("paid_price", sa.Numeric(14, 2), nullable=True),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("quoted_price_usd", sa.Numeric(12, 2), nullable=True),
        sa.Column("paid_price_usd", sa.Numeric(12, 2), nullable=True),
        sa.Column("city", sa.String(80), nullable=True),
        sa.Column("venue_type", sa.String(24), server_default="other", nullable=False),
        sa.Column("bought", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint("currency IN ('USD', 'UZS')", name="ck_price_reports_currency"),
        sa.CheckConstraint(
            "venue_type IN ('bazaar', 'supermarket', 'cafe', 'workshop', 'other')",
            name="ck_price_reports_venue_type",
        ),
        sa.CheckConstraint(
            "quoted_price IS NOT NULL OR paid_price IS NOT NULL",
            name="ck_price_reports_has_price",
        ),
        sa.CheckConstraint(
            "(quoted_price IS NULL OR quoted_price >= 0) AND "
            "(paid_price IS NULL OR paid_price >= 0)",
            name="ck_price_reports_non_negative",
        ),
    )
    op.create_index(
        "ix_price_reports_product_created",
        "product_price_reports",
        ["product_id", "created_at"],
    )
    op.create_index(
        "ix_price_reports_norm_created",
        "product_price_reports",
        ["normalized_name", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_price_reports_norm_created", table_name="product_price_reports")
    op.drop_index("ix_price_reports_product_created", table_name="product_price_reports")
    op.drop_table("product_price_reports")
    op.drop_index("ix_price_inquiries_guest_status", table_name="product_price_inquiries")
    op.drop_table("product_price_inquiries")
