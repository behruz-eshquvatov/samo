"""Seed a small, sourced catalog for Tashkent and Samarkand."""

import json
from uuid import NAMESPACE_URL, uuid5

import sqlalchemy as sa
from alembic import op
from geoalchemy2 import Geography
from sqlalchemy.dialects.postgresql import JSONB

revision = "0003_seed_places"
down_revision = "0002_places"
branch_labels = None
depends_on = None

TASHKENT = "11111111-1111-4111-8111-111111111111"
SAMARKAND = "22222222-2222-4222-8222-222222222222"


def source(name, url, status="published_listing"):
    return {"name": name, "url": url, "checked_on": "2026-11-19", "data_status": status}


CHORSU = source("Visit Tashkent", "https://visit.tashkent.uz/en/attraction/27")
BESH_QOZON = source("Visit Tashkent", "https://visit.tashkent.uz/more/restaurant/153")
HAZRATI_IMAM = source("Visit Tashkent", "https://visit.tashkent.uz/en/about-city/")
SAMARKAND_HERITAGE = source(
    "UNESCO World Heritage Centre", "https://whc.unesco.org/en/list/603/", "verified"
)
SAMARKAND_TOURISM = source("Uzbekistan Travel", "https://uzbekistan.travel/en/i/samarkand/")
SAMARKAND_ACCESS = source(
    "Samarkand tourism accessibility inventory",
    "https://old.samarkand2025.uz/uploads/filesystems/file/0b9a873d1cdd4cba88bf93c6f4b568d7.pdf",
)

PLACES = [
    {
        "slug": "chorsu-bazaar",
        "destination_id": TASHKENT,
        "category": "market",
        "names": {"en": "Chorsu Bazaar", "uz": "Chorsu bozori", "ru": "Базар Чорсу"},
        "descriptions": {
            "en": "A market in Tashkent’s old city, centered on a domed hall.",
            "uz": "Toshkentning eski shahar qismidagi gumbazli bozor.",
            "ru": "Рынок в старой части Ташкента с купольным павильоном.",
        },
        "lat": 41.32677,
        "lon": 69.23506,
        "identity_source": CHORSU,
        "location_source": source(
            "Uzbekistan nomination dossier published by UNESCO",
            "https://whc.unesco.org/document/226095",
        ),
        "opening_hours": {
            "opens_at": "09:00",
            "closes_at": "18:00",
            "source": {**CHORSU, "data_status": "published_hours"},
        },
    },
    {
        "slug": "besh-qozon",
        "destination_id": TASHKENT,
        "category": "restaurant",
        "names": {"en": "Besh Qozon", "uz": "Besh Qozon", "ru": "Беш Казан"},
        "descriptions": {
            "en": "A Tashkent plov center on Iftikhor Street.",
            "uz": "Iftixor ko‘chasidagi Toshkent osh markazi.",
            "ru": "Ташкентский центр плова на улице Ифтихор.",
        },
        "lat": 41.3476,
        "lon": 69.2852,
        "identity_source": BESH_QOZON,
        "location_source": source(
            "Open Travel Guide",
            "https://opentravelguide.com/uzbekistan/tashkent-city/tashkent/restaurants/"
            "besh-qozon-central-asian-plov-center/",
            "estimated",
        ),
        "dishes": {"plov": BESH_QOZON},
    },
    {
        "slug": "hazrati-imam",
        "destination_id": TASHKENT,
        "category": "religious_site",
        "names": {
            "en": "Hazrati Imam Complex",
            "uz": "Hazrati Imom majmuasi",
            "ru": "Комплекс Хазрати Имам",
        },
        "descriptions": {
            "en": "A religious complex in Tashkent’s old city.",
            "uz": "Toshkentning eski shahar qismidagi diniy majmua.",
            "ru": "Религиозный комплекс в старой части Ташкента.",
        },
        "lat": 41.3375,
        "lon": 69.2411,
        "identity_source": HAZRATI_IMAM,
        "location_source": source(
            "Open Travel Guide",
            "https://opentravelguide.com/uzbekistan/tashkent-city/tashkent/attractions/"
            "khast-imam-complex/",
            "estimated",
        ),
    },
    {
        "slug": "registan",
        "destination_id": SAMARKAND,
        "category": "landmark",
        "names": {"en": "Registan Square", "uz": "Registon maydoni", "ru": "Площадь Регистан"},
        "descriptions": {
            "en": "A historic square framed by three madrasas.",
            "uz": "Uchta madrasa bilan o‘ralgan tarixiy maydon.",
            "ru": "Историческая площадь, окружённая тремя медресе.",
        },
        "lat": 39.655,
        "lon": 66.97557,
        "identity_source": SAMARKAND_HERITAGE,
        "location_source": SAMARKAND_ACCESS,
        "accessibility_source": SAMARKAND_ACCESS,
    },
    {
        "slug": "siyob-bazaar",
        "destination_id": SAMARKAND,
        "category": "market",
        "names": {"en": "Siyob Bazaar", "uz": "Siyob bozori", "ru": "Сиабский базар"},
        "descriptions": {
            "en": "A market beside the Bibi-Khanum Mosque in old Samarkand.",
            "uz": "Eski Samarqanddagi Bibixonim masjidi yonidagi bozor.",
            "ru": "Рынок рядом с мечетью Биби-Ханым в старой части Самарканда.",
        },
        "lat": 39.66133,
        "lon": 66.98108,
        "identity_source": SAMARKAND_TOURISM,
        "location_source": SAMARKAND_ACCESS,
    },
    {
        "slug": "bibi-khanum-mosque",
        "destination_id": SAMARKAND,
        "category": "religious_site",
        "names": {
            "en": "Bibi-Khanum Mosque",
            "uz": "Bibixonim masjidi",
            "ru": "Мечеть Биби-Ханым",
        },
        "descriptions": {
            "en": "A historic mosque near Siyob Bazaar.",
            "uz": "Siyob bozori yaqinidagi tarixiy masjid.",
            "ru": "Историческая мечеть рядом с Сиабским базаром.",
        },
        "lat": 39.66076,
        "lon": 66.98031,
        "identity_source": SAMARKAND_HERITAGE,
        "location_source": SAMARKAND_ACCESS,
    },
]

places = sa.table(
    "places",
    *(
        sa.column(name)
        for name in (
            "id",
            "destination_id",
            "category",
            "names",
            "descriptions",
            "location",
            "identity_source",
            "location_source",
            "opening_hours",
            "dishes",
            "wheelchair_accessible",
            "accessibility_source",
        )
    ),
)


def json_value(value):
    return sa.cast(op.inline_literal(json.dumps(value, ensure_ascii=False)), JSONB)


def uuid_value(value):
    return sa.cast(op.inline_literal(str(value)), sa.Uuid())


def place_id(slug):
    return uuid5(NAMESPACE_URL, f"https://github.com/behruz-eshquvatov/samo/places/{slug}")


def upgrade() -> None:
    for place in PLACES:
        point = op.inline_literal(f"SRID=4326;POINT({place['lon']} {place['lat']})")
        accessibility = place.get("accessibility_source")
        hours = place.get("opening_hours")
        op.execute(
            places.insert().values(
                id=uuid_value(place_id(place["slug"])),
                destination_id=uuid_value(place["destination_id"]),
                category=op.inline_literal(place["category"]),
                names=json_value(place["names"]),
                descriptions=json_value(place["descriptions"]),
                location=sa.cast(point, Geography(geometry_type="POINT", srid=4326)),
                identity_source=json_value(place["identity_source"]),
                location_source=json_value(place["location_source"]),
                opening_hours=json_value(hours) if hours else sa.null(),
                dishes=json_value(place.get("dishes", {})),
                wheelchair_accessible=sa.true() if accessibility else sa.null(),
                accessibility_source=json_value(accessibility) if accessibility else sa.null(),
            )
        )


def downgrade() -> None:
    for place in PLACES:
        op.execute(places.delete().where(places.c.id == uuid_value(place_id(place["slug"]))))
