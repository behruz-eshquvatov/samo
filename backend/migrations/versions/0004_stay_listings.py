"""Create and seed the accommodation directory."""

import json
from uuid import NAMESPACE_URL, UUID, uuid5

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0004_stay_listings"
down_revision = "0003_seed_places"
branch_labels = None
depends_on = None

TASHKENT = "11111111-1111-4111-8111-111111111111"
SAMARKAND = "22222222-2222-4222-8222-222222222222"
HILTON_TASHKENT = "https://www.hilton.com/en/hotels/tastchi-hilton-tashkent-city/"
HILTON_SAMARKAND = "https://www.hilton.com/en/hotels/skdsrhi-hilton-samarkand-regency/"
BESHIC = "https://beshichotels.com/tashkent/be-shic-hostel/"
JAHONGIR = "https://www.jahongirbandb.uz/"


def source(name, url):
    return {"name": name, "url": url, "checked_on": "2026-11-19"}


LISTINGS = (
    {
        "slug": "hilton-tashkent-city",
        "destination_id": TASHKENT,
        "kind": "hotel",
        "name": "Hilton Tashkent City",
        "address": "1 Ukchi Street, Tashkent",
        "website_url": HILTON_TASHKENT,
        "amenities": ["wifi", "pool", "fitness_center", "spa", "restaurant", "free_parking"],
        "descriptions": {
            "en": "A hotel in Tashkent City with an indoor pool and a rooftop restaurant.",
            "uz": "Tashkent City hududidagi yopiq basseyn va tomdagi restoranga ega mehmonxona.",
            "ru": "Отель в Ташкент-Сити с крытым бассейном и рестораном на крыше.",
        },
        "sources": [
            source("Hilton Tashkent City", HILTON_TASHKENT),
            source("Hilton Tashkent City amenities", f"{HILTON_TASHKENT}hotel-info/"),
        ],
    },
    {
        "slug": "beshic-hostel",
        "destination_id": TASHKENT,
        "kind": "hostel",
        "name": "BeShic Hostel",
        "address": "9A Bunyodkor Branch Street, Tashkent",
        "website_url": BESHIC,
        "amenities": ["wifi", "shared_kitchen"],
        "descriptions": {
            "en": "A hostel in the Kamolon neighborhood with a shared kitchen.",
            "uz": "Kamolon hududidagi umumiy oshxonaga ega xostel.",
            "ru": "Хостел с общей кухней в районе Камолон.",
        },
        "sources": [source("BeShic Hostel", BESHIC)],
    },
    {
        "slug": "hilton-samarkand-regency",
        "destination_id": SAMARKAND,
        "kind": "hotel",
        "name": "Hilton Samarkand Regency",
        "address": "Grebnoy Kanal, Samarkand",
        "lat": 39.660363,
        "lon": 67.058979,
        "website_url": HILTON_SAMARKAND,
        "amenities": ["pool", "fitness_center", "spa", "restaurant", "free_parking"],
        "descriptions": {
            "en": "A hotel by the rowing canal with indoor and outdoor pools.",
            "uz": "Eshkak eshish kanali yonidagi yopiq va ochiq basseynli mehmonxona.",
            "ru": "Отель у гребного канала с крытым и открытым бассейнами.",
        },
        "sources": [
            source("Hilton Samarkand Regency", HILTON_SAMARKAND),
            source(
                "Samarkand tourism accessibility inventory",
                "https://old.samarkand2025.uz/uploads/filesystems/file/"
                "0b9a873d1cdd4cba88bf93c6f4b568d7.pdf",
            ),
        ],
    },
    {
        "slug": "jahongir-guest-house",
        "destination_id": SAMARKAND,
        "kind": "guesthouse",
        "name": "Jahongir Guest House",
        "address": "4 Chirokchi Street, Samarkand",
        "lat": 39.650176,
        "lon": 66.978082,
        "website_url": JAHONGIR,
        "amenities": ["wifi"],
        "descriptions": {
            "en": "A guesthouse on Chirokchi Street with a courtyard.",
            "uz": "Chiroqchi ko‘chasidagi hovlili mehmon uyi.",
            "ru": "Гостевой дом с внутренним двором на улице Чирокчи.",
        },
        "sources": [
            source("Jahongir Guest House contact page", f"{JAHONGIR}contact-us.php"),
            source(
                "Jahongir Guest House room details", f"{JAHONGIR}jahongir-hotel-family-room.php"
            ),
        ],
    },
)


def upgrade() -> None:
    stays = op.create_table(
        "stay_listings",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("destination_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("address", sa.String(240), nullable=False),
        sa.Column("lat", sa.Float()),
        sa.Column("lon", sa.Float()),
        sa.Column("amenities", JSONB(), nullable=False),
        sa.Column("descriptions", JSONB(), nullable=False),
        sa.Column("website_url", sa.Text()),
        sa.Column("sources", JSONB(), nullable=False),
        sa.Column("nightly_amount", sa.Numeric(14, 2)),
        sa.Column("currency", sa.String(3)),
        sa.Column("price_source", JSONB(none_as_null=True)),
        sa.CheckConstraint(
            "kind IN ('hotel', 'hostel', 'guesthouse')", name="ck_stay_listings_kind"
        ),
        sa.CheckConstraint(
            "(lat IS NULL AND lon IS NULL) OR "
            "(lat IS NOT NULL AND lon IS NOT NULL AND lat BETWEEN -90 AND 90 "
            "AND lon BETWEEN -180 AND 180)",
            name="ck_stay_listings_coordinates",
        ),
        sa.CheckConstraint(
            "(nightly_amount IS NULL AND currency IS NULL AND price_source IS NULL) OR "
            "(nightly_amount IS NOT NULL AND nightly_amount >= 0 AND currency IS NOT NULL "
            "AND currency ~ '^[A-Z]{3}$' AND price_source IS NOT NULL)",
            name="ck_stay_listings_price",
        ),
    )
    op.create_index("ix_stay_listings_destination", "stay_listings", ["destination_id", "id"])

    for listing in LISTINGS:
        values = {key: value for key, value in listing.items() if key != "slug"}
        values["id"] = uuid5(NAMESPACE_URL, f"samo/stays/{listing['slug']}")
        values["destination_id"] = UUID(listing["destination_id"])
        for key in ("amenities", "descriptions", "sources"):
            values[key] = sa.cast(
                op.inline_literal(json.dumps(values[key], ensure_ascii=False)), JSONB
            )
        op.execute(stays.insert().values(**values))


def downgrade() -> None:
    op.drop_table("stay_listings")
