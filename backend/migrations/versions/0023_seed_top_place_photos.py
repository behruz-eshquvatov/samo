"""Seed cover photos for top Tashkent & Samarkand places."""

import json
from pathlib import Path
from uuid import UUID

import sqlalchemy as sa
from alembic import op

revision = "0023_seed_top_place_photos"
down_revision = "0022_top_places_tags_and_seed"
branch_labels = None
depends_on = None

SEED_DIR = (
    Path(__file__).resolve().parents[2]
    / "src"
    / "samo"
    / "modules"
    / "places"
    / "seed_photos"
)


def upgrade() -> None:
    manifest_path = SEED_DIR / "manifest.json"
    if not manifest_path.exists():
        return
    items = json.loads(manifest_path.read_text(encoding="utf-8"))
    conn = op.get_bind()

    stmt = sa.text(
        """
        INSERT INTO place_photos (
            id, place_id, author, license, caption, is_cover,
            content_type, width, height, size_bytes, sha256, content
        )
        SELECT
            :id, :place_id, :author, :license, NULL, true,
            'image/jpeg', 800, 600, :size_bytes, :sha256, :content
        WHERE EXISTS (SELECT 1 FROM places WHERE id = :place_id)
          AND NOT EXISTS (SELECT 1 FROM place_photos WHERE place_id = :place_id AND is_cover = true)
        ON CONFLICT (id) DO NOTHING
        """
    )

    for item in items:
        img_bytes = (SEED_DIR / item["filename"]).read_bytes()
        conn.execute(
            stmt,
            {
                "id": UUID(item["photo_id"]),
                "place_id": UUID(item["place_id"]),
                "author": item["author"],
                "license": item["license"],
                "size_bytes": item["size_bytes"],
                "sha256": item["sha256"],
                "content": img_bytes,
            },
        )


def downgrade() -> None:
    manifest_path = SEED_DIR / "manifest.json"
    if not manifest_path.exists():
        return
    items = json.loads(manifest_path.read_text(encoding="utf-8"))
    ids = [UUID(item["photo_id"]) for item in items]
    op.get_bind().execute(
        sa.text("DELETE FROM place_photos WHERE id = ANY(:ids)"),
        {"ids": ids},
    )
