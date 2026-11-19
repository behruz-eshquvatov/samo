"""Store editable budget settings for saved trips."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0008_trip_budgets"
down_revision = "0007_trip_stop_progress"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "trip_budgets",
        sa.Column(
            "trip_id", sa.Uuid(), sa.ForeignKey("trips.id", ondelete="CASCADE"), primary_key=True
        ),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("category_caps", JSONB(), nullable=False),
        sa.CheckConstraint("amount >= 0", name="ck_trip_budgets_amount"),
        sa.CheckConstraint("currency ~ '^[A-Z]{3}$'", name="ck_trip_budgets_currency"),
        sa.CheckConstraint("jsonb_typeof(category_caps) = 'object'", name="ck_trip_budgets_caps"),
    )
    op.execute(
        "INSERT INTO trip_budgets (trip_id, amount, currency, category_caps) "
        "SELECT id, (budget #>> '{requested,amount}')::numeric, "
        "budget #>> '{requested,currency}', '{}'::jsonb FROM trips"
    )


def downgrade() -> None:
    op.drop_table("trip_budgets")
