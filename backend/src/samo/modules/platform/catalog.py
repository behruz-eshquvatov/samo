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
)
DESTINATIONS_BY_ID = {destination.id: destination for destination in DESTINATIONS}
