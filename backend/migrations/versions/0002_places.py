"""Create the PostGIS place catalog."""

import sqlalchemy as sa
from alembic import op
from geoalchemy2 import Geography
from sqlalchemy.dialects.postgresql import JSONB

revision = "0002_places"
down_revision = "0001_guest_sessions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS postgis")
    op.create_table(
        "places",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("destination_id", sa.Uuid(), nullable=False),
        sa.Column("category", sa.String(32), nullable=False),
        sa.Column("names", JSONB(), nullable=False),
        sa.Column("descriptions", JSONB(), nullable=False),
        sa.Column(
            "location",
            Geography(geometry_type="POINT", srid=4326, spatial_index=False),
            nullable=False,
        ),
        sa.Column("identity_source", JSONB(), nullable=False),
        sa.Column("location_source", JSONB(), nullable=False),
        sa.Column("opening_hours", JSONB(none_as_null=True)),
        sa.Column("dishes", JSONB(), nullable=False),
        sa.Column("wheelchair_accessible", sa.Boolean()),
        sa.Column("accessibility_source", JSONB(none_as_null=True)),
        sa.Column("price_min", sa.Numeric(14, 2)),
        sa.Column("price_max", sa.Numeric(14, 2)),
        sa.Column("currency", sa.String(3)),
        sa.Column("price_source", JSONB(none_as_null=True)),
        sa.CheckConstraint(
            "category IN ('market', 'religious_site', 'restaurant', 'landmark')",
            name="ck_places_category",
        ),
        sa.CheckConstraint(
            "(wheelchair_accessible IS NULL) = (accessibility_source IS NULL)",
            name="ck_places_accessibility_source",
        ),
        sa.CheckConstraint(
            "(price_min IS NULL AND price_max IS NULL AND currency IS NULL "
            "AND price_source IS NULL) OR "
            "(price_min IS NOT NULL AND price_max IS NOT NULL AND currency IS NOT NULL "
            "AND price_source IS NOT NULL "
            "AND price_min >= 0 AND price_max >= price_min AND currency ~ '^[A-Z]{3}$')",
            name="ck_places_price_range",
        ),
    )
    op.create_index("ix_places_location", "places", ["location"], postgresql_using="gist")
    op.create_index("ix_places_destination_category", "places", ["destination_id", "category"])


def downgrade() -> None:
    op.drop_table("places")
