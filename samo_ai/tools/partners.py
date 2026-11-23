"""Paying partner venues, read from a local JSON file behind `PartnerSource`.

Partners pay to be recommended, so the rules are enforced here, not only in the prompt:
only active partners, only within their own detour limit, at most one per answer, and the
pitch is only what the partner file says.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Protocol

from pydantic import BaseModel, Field

from samo_ai.contract import PlaceCard
from samo_ai.nlp.bearing import estimated_walk_minutes, haversine_m

DEFAULT_MAX_DETOUR_M = 1200  # about a 10–12 minute walk
_CATEGORY_GROUPS = {"food": {"restaurant", "cafe"}, "restaurant": {"restaurant", "cafe"}, "cafe": {"restaurant", "cafe"},
                    "souvenir": {"market"}, "market": {"market"}, "hotel": {"hotel"}}


class Partner(BaseModel):
    place_id: str
    business_name: str
    category: str
    city: str | None = None
    lat: float
    lng: float
    pitch_points: dict[str, list[str]] = Field(default_factory=dict)
    max_detour_meters: int = DEFAULT_MAX_DETOUR_M
    avg_price_uzs: float | None = None
    is_active: bool = True

    def pitch(self, language: str) -> list[str]:
        return self.pitch_points.get(language) or self.pitch_points.get("en", [])


class PartnerSource(Protocol):
    def all(self) -> list[Partner]: ...


class JsonPartnerSource:
    def __init__(self, path: Path) -> None:
        raw = json.loads(path.read_text(encoding="utf-8"))
        self._partners = [Partner.model_validate(item) for item in raw["partners"]]

    def all(self) -> list[Partner]:
        return list(self._partners)


def find_partners(
    source: PartnerSource,
    category: str,
    lat: float,
    lng: float,
    *,
    max_walk_minutes: int | None = None,
    max_price_uzs: float | None = None,
    exclude_categories: list[str] | None = None,
) -> list[tuple[Partner, float]]:
    """At most one (partner, distance_m): active, matching, and within its detour limit."""
    wanted = _CATEGORY_GROUPS.get(category.lower(), {category.lower()})
    excluded = set(exclude_categories or [])
    candidates = []
    for partner in source.all():
        if not partner.is_active or partner.category not in wanted or partner.category in excluded:
            continue
        distance = haversine_m(lat, lng, partner.lat, partner.lng)
        if distance > (partner.max_detour_meters or DEFAULT_MAX_DETOUR_M):
            continue
        if max_walk_minutes is not None and estimated_walk_minutes(distance) > max_walk_minutes:
            continue
        if max_price_uzs is not None and partner.avg_price_uzs is not None and partner.avg_price_uzs > max_price_uzs:
            continue
        candidates.append((partner, distance))
    candidates.sort(key=lambda item: item[1])
    return candidates[:1]


def partner_card(partner: Partner, distance_m: float) -> PlaceCard:
    return PlaceCard(
        place_id=partner.place_id,
        name=partner.business_name,
        lat=partner.lat,
        lng=partner.lng,
        walk_minutes=estimated_walk_minutes(distance_m),
        sponsored=True,
    )
