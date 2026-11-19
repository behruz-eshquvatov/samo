"""Store manually recorded trip expenses and creation keys."""

import sqlalchemy as sa
from alembic import op

revision = "0011_trip_expenses"
down_revision = "0010_published_hours"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "trip_expenses",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "trip_id", sa.Uuid(), sa.ForeignKey("trips.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("category", sa.String(24), nullable=False),
        sa.Column("spent_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("note", sa.String(200)),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("amount > 0", name="ck_trip_expenses_amount"),
        sa.CheckConstraint("currency ~ '^[A-Z]{3}$'", name="ck_trip_expenses_currency"),
        sa.CheckConstraint("version >= 1", name="ck_trip_expenses_version"),
    )
    op.create_index(
        "ix_trip_expenses_trip_created", "trip_expenses", ["trip_id", "created_at", "id"]
    )
    op.create_table(
        "trip_expense_creations",
        sa.Column(
            "trip_id", sa.Uuid(), sa.ForeignKey("trips.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("idempotency_key", sa.String(128), primary_key=True),
        sa.Column("expense_id", sa.Uuid(), nullable=False),
        sa.Column("request_fingerprint", sa.String(64), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("trip_expense_creations")
    op.drop_table("trip_expenses")
