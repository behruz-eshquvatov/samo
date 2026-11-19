"""Add optional titles and notes to saved trips."""

import sqlalchemy as sa
from alembic import op

revision = "0013_trip_metadata"
down_revision = "0012_saved_places"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("trips", sa.Column("title", sa.String(100), nullable=True))
    op.add_column("trips", sa.Column("note", sa.String(1000), nullable=True))


def downgrade() -> None:
    op.drop_column("trips", "note")
    op.drop_column("trips", "title")
