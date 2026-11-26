from uuid import UUID

from samo.modules.platform.schemas import Coverage, Destination

DESTINATIONS = (
    Destination(
        id=UUID("11111111-1111-4111-8111-111111111111"),
        slug="tashkent",
        names={"uz": "Toshkent", "ru": "Ташкент", "en": "Tashkent"},
        coverage=Coverage(places=True, accommodation=True),
    ),
    Destination(
        id=UUID("22222222-2222-4222-8222-222222222222"),
        slug="samarkand",
        names={"uz": "Samarqand", "ru": "Самарканд", "en": "Samarkand"},
        coverage=Coverage(places=True, accommodation=True),
    ),
    Destination(
        id=UUID("33333333-3333-4333-8333-333333333333"),
        slug="bukhara",
        names={"uz": "Buxoro", "ru": "Бухара", "en": "Bukhara"},
        coverage=Coverage(places=False, accommodation=True),
    ),
    Destination(
        id=UUID("44444444-4444-4444-8444-444444444444"),
        slug="khiva",
        names={"uz": "Xiva", "ru": "Хива", "en": "Khiva"},
        coverage=Coverage(places=False, accommodation=True),
    ),
)
DESTINATIONS_BY_ID = {destination.id: destination for destination in DESTINATIONS}
