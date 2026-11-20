"""P2 partner SaaS, subscriptions, invoices, audit logs, and disruptions."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0017_p2_partner_operations"
down_revision = "0016_p1_local_workflows"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "partners",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("status", sa.String(50), server_default="active", nullable=False),
        sa.Column("contact_email", sa.String(255), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )

    op.create_table(
        "partner_staff",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "partner_id",
            sa.Uuid(),
            sa.ForeignKey("partners.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("role", sa.String(50), server_default="owner", nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_partner_staff_partner_id", "partner_staff", ["partner_id"])
    op.create_index("ix_partner_staff_token_hash", "partner_staff", ["token_hash"])

    op.create_table(
        "partner_venues",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "partner_id",
            sa.Uuid(),
            sa.ForeignKey("partners.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "place_id",
            sa.Uuid(),
            sa.ForeignKey("places.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("verification_status", sa.String(50), server_default="verified", nullable=False),
        sa.Column("proposed_changes", JSONB(none_as_null=True), nullable=True),
        sa.Column("menu", JSONB(none_as_null=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_partner_venues_partner_id", "partner_venues", ["partner_id"])
    op.create_index("ix_partner_venues_place_id", "partner_venues", ["place_id"])

    op.create_table(
        "partner_offers",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "venue_id",
            sa.Uuid(),
            sa.ForeignKey("partner_venues.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.String(1000), nullable=False),
        sa.Column("discount_percent", sa.Integer(), nullable=True),
        sa.Column("promo_code", sa.String(50), nullable=True),
        sa.Column("terms", sa.String(1000), nullable=True),
        sa.Column("valid_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("valid_through", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(50), server_default="active", nullable=False),
        sa.Column("is_sponsored", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column(
            "sponsorship_disclosure",
            sa.String(200),
            server_default="Sponsored promotion",
            nullable=True,
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_partner_offers_venue_id", "partner_offers", ["venue_id"])

    op.create_table(
        "partner_subscriptions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "partner_id",
            sa.Uuid(),
            sa.ForeignKey("partners.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "venue_id",
            sa.Uuid(),
            sa.ForeignKey("partner_venues.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("plan", sa.String(50), server_default="standard", nullable=False),
        sa.Column("status", sa.String(50), server_default="active", nullable=False),
        sa.Column("current_period_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("current_period_end", sa.DateTime(timezone=True), nullable=False),
        sa.Column("cancel_at_period_end", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_partner_subscriptions_partner_id", "partner_subscriptions", ["partner_id"])
    op.create_index("ix_partner_subscriptions_venue_id", "partner_subscriptions", ["venue_id"])

    op.create_table(
        "partner_invoices",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "partner_id",
            sa.Uuid(),
            sa.ForeignKey("partners.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "subscription_id",
            sa.Uuid(),
            sa.ForeignKey("partner_subscriptions.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("invoice_number", sa.String(100), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("status", sa.String(50), server_default="paid", nullable=False),
        sa.Column("hosted_invoice_url", sa.String(500), nullable=True),
        sa.Column("pdf_url", sa.String(500), nullable=True),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_partner_invoices_partner_id", "partner_invoices", ["partner_id"])
    op.create_index("ix_partner_invoices_subscription_id", "partner_invoices", ["subscription_id"])

    op.create_table(
        "partner_analytics",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "venue_id",
            sa.Uuid(),
            sa.ForeignKey("partner_venues.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("impressions", sa.Integer(), server_default="0", nullable=False),
        sa.Column("referrals", sa.Integer(), server_default="0", nullable=False),
        sa.Column("conversions", sa.Integer(), server_default="0", nullable=False),
    )
    op.create_index("ix_partner_analytics_venue_id", "partner_analytics", ["venue_id"])
    op.create_index("ix_partner_analytics_date", "partner_analytics", ["date"])

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("actor_id", sa.String(100), nullable=False),
        sa.Column("actor_type", sa.String(50), nullable=False),
        sa.Column("action", sa.String(100), nullable=False),
        sa.Column("target_type", sa.String(100), nullable=False),
        sa.Column("target_id", sa.String(100), nullable=False),
        sa.Column("details", JSONB(), server_default="{}", nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_audit_logs_created_at", "audit_logs", ["created_at"])

    op.create_table(
        "payment_webhook_deliveries",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("provider", sa.String(50), nullable=False),
        sa.Column("delivery_id", sa.String(200), nullable=False),
        sa.Column("event_type", sa.String(100), nullable=False),
        sa.Column("payload", JSONB(), nullable=False),
        sa.Column(
            "processed_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column("status", sa.String(50), server_default="processed", nullable=False),
    )
    op.create_index(
        "ix_payment_webhooks_delivery", "payment_webhook_deliveries", ["provider", "delivery_id"]
    )

    op.create_table(
        "transport_disruptions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("operator", sa.String(100), nullable=False),
        sa.Column("service_number", sa.String(50), nullable=True),
        sa.Column("mode", sa.String(20), nullable=False),
        sa.Column("severity", sa.String(20), nullable=False),
        sa.Column("summary", sa.String(300), nullable=False),
        sa.Column("description", sa.String(2000), nullable=False),
        sa.Column("valid_from", sa.DateTime(timezone=True), nullable=False),
        sa.Column("valid_through", sa.DateTime(timezone=True), nullable=True),
        sa.Column("source", JSONB(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )


def downgrade() -> None:
    op.drop_table("transport_disruptions")
    op.drop_table("payment_webhook_deliveries")
    op.drop_table("audit_logs")
    op.drop_table("partner_analytics")
    op.drop_table("partner_invoices")
    op.drop_table("partner_subscriptions")
    op.drop_table("partner_offers")
    op.drop_table("partner_venues")
    op.drop_table("partner_staff")
    op.drop_table("partners")
