"""Add museum data and persist timed visits on saved trip stops."""

import json
from uuid import NAMESPACE_URL, UUID, uuid5

import sqlalchemy as sa
from alembic import op
from geoalchemy2 import Geography
from sqlalchemy.dialects.postgresql import JSONB

revision = "0010_published_hours"
down_revision = "0009_trip_replans"
branch_labels = None
depends_on = None

REVIEWED = "2026-11-19"
REVIEW_UNTIL = "2026-12-19"
MUSEUM_URL = (
    "https://samarkandmuseum.uz/en/muzei-dlya-menyu/samarkand-regional-local-history-museum"
)
MUSEUM_ID = uuid5(NAMESPACE_URL, "samo/places/samarkand-regional-museum")
SAMARKAND_ID = UUID("22222222-2222-4222-8222-222222222222")


def source(name, url, status):
    return {"name": name, "url": url, "checked_on": REVIEWED, "data_status": status}


def json_value(value):
    return sa.cast(op.inline_literal(json.dumps(value, ensure_ascii=False)), JSONB)


def upgrade() -> None:
    op.drop_constraint("ck_places_category", "places", type_="check")
    op.create_check_constraint(
        "ck_places_category",
        "places",
        "category IN ('market', 'religious_site', 'restaurant', 'landmark', 'museum')",
    )
    op.add_column("trip_stops", sa.Column("scheduled_visit", JSONB(none_as_null=True)))

    places = sa.table(
        "places",
        sa.column("id", sa.Uuid()),
        sa.column("destination_id", sa.Uuid()),
        *(
            sa.column(name)
            for name in (
                "category",
                "names",
                "descriptions",
                "location",
                "identity_source",
                "location_source",
                "opening_hours",
                "dishes",
            )
        ),
    )
    op.execute(
        places.insert().values(
            id=MUSEUM_ID,
            destination_id=SAMARKAND_ID,
            category=op.inline_literal("museum"),
            names=json_value(
                {
                    "en": "Samarkand Regional Museum of Local Lore",
                    "uz": "Samarqand viloyat o‘lkashunoslik muzeyi",
                    "ru": "Самаркандский областной краеведческий музей",
                }
            ),
            descriptions=json_value(
                {
                    "en": "Regional history collections in the former Kalantarov house.",
                    "uz": "Kalantarovning sobiq uyidagi mintaqa tarixiga oid to‘plamlar.",
                    "ru": "Коллекции по истории региона в бывшем доме Калантарова.",
                }
            ),
            location=sa.cast(
                op.inline_literal("SRID=4326;POINT(66.954414 39.653484)"),
                Geography(geometry_type="POINT", srid=4326),
            ),
            identity_source=json_value(
                source("Samarkand State Museum-Reserve", MUSEUM_URL, "published_listing")
            ),
            location_source=json_value(
                source(
                    "Center for Jewish Art",
                    "https://cja.huji.ac.il/?id=11779&mode=set",
                    "published_listing",
                )
            ),
            opening_hours=json_value(
                {
                    "opens_at": "09:00",
                    "closes_at": "18:00",
                    "open_weekdays": [1, 2, 3, 4, 5, 6, 7],
                    "valid_through": REVIEW_UNTIL,
                    "source": source(
                        "Samarkand State Museum-Reserve", MUSEUM_URL, "published_hours"
                    ),
                }
            ),
            dishes=json_value({}),
        )
    )


def downgrade() -> None:
    places = sa.table("places", sa.column("id", sa.Uuid()))
    op.execute(places.delete().where(places.c.id == MUSEUM_ID))
    op.drop_constraint("ck_places_category", "places", type_="check")
    op.create_check_constraint(
        "ck_places_category",
        "places",
        "category IN ('market', 'religious_site', 'restaurant', 'landmark')",
    )
    op.drop_column("trip_stops", "scheduled_visit")
