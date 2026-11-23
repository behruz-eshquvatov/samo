"""Place search behind the `PlaceSource` interface. No Google Maps.

Sources:
- `MockPlaceSource`: a JSON fixture, for tests and the CLI.
- `SamoBackendPlaceSource`: the Samo backend's curated catalog (GET /api/v1/places).

Every result passes the Uzbekistan-only filter, and the LLM only ever sees compact dicts.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Protocol

import httpx
from pydantic import BaseModel, Field

from samo_ai.contract import PlaceCard
from samo_ai.nlp.bearing import estimated_walk_minutes, haversine_m
from samo_ai.nlp.language import words
from samo_ai.nlp.normalize import canonical_city
from samo_ai.nlp.router import CATEGORY_KEYWORDS
from samo_ai.voice.cache import Cache, make_key

logger = logging.getLogger(__name__)

# Rough rectangle around Uzbekistan (lat/lng). It also covers parts of the neighbours,
# so results are post-filtered by country as well.
UZ_BOUNDS = {"south": 37.1, "west": 55.9, "north": 45.6, "east": 73.2}
_NEIGHBOURS = ("kazakhstan", "kyrgyzstan", "tajikistan", "turkmenistan", "afghanistan",
               "казахстан", "кыргызстан", "киргизия", "таджикистан", "туркменистан", "афганистан",
               "qozog'iston", "qirg'iziston", "tojikiston", "turkmaniston", "afg'oniston")
_PRICE_HINTS = {1: "budget", 2: "moderate", 3: "pricey", 4: "expensive"}
CITY_CENTERS = {
    "Tashkent": (41.3111, 69.2797),
    "Samarkand": (39.6542, 66.9597),
    "Bukhara": (39.7747, 64.4286),
    "Khiva": (41.3783, 60.3639),
}
CITY_RADIUS_M = 25_000


class Place(BaseModel):
    place_id: str
    name: str
    category: str
    city: str | None = None
    address: str | None = None
    country: str | None = "UZ"
    lat: float
    lng: float
    rating: float | None = None
    open_now: bool | None = None
    price_level: int | None = Field(default=None, ge=1, le=4)
    avg_price_uzs: float | None = None
    visit_minutes: int = 60
    tags: list[str] = Field(default_factory=list)


def in_uzbekistan(place: Place) -> bool:
    """True if the place is inside the Uzbekistan rectangle and not labelled as a neighbour."""
    inside = UZ_BOUNDS["south"] <= place.lat <= UZ_BOUNDS["north"] and UZ_BOUNDS["west"] <= place.lng <= UZ_BOUNDS["east"]
    if not inside:
        return False
    if place.country and place.country.upper() not in {"UZ", "UZB", "UZBEKISTAN"}:
        return False
    address = (place.address or "").lower()
    return not any(name in address for name in _NEIGHBOURS)


def _in_city(place: Place, city: str) -> bool:
    """Match on the city field when the source has one, otherwise on distance from the centre."""
    if place.city:
        return place.city == city
    center = CITY_CENTERS.get(city)
    return bool(center) and haversine_m(center[0], center[1], place.lat, place.lng) <= CITY_RADIUS_M


def walk_minutes_from(place: Place, lat: float | None, lng: float | None) -> int | None:
    if lat is None or lng is None:
        return None
    return estimated_walk_minutes(haversine_m(lat, lng, place.lat, place.lng))


def compact(place: Place, lat: float | None = None, lng: float | None = None) -> dict:
    """The few fields the LLM needs. Never pass raw source data to the model."""
    data = {
        "place_id": place.place_id,
        "name": place.name,
        "category": place.category,
        "city": place.city,
        "address": place.address,
        "rating": place.rating,
        "open_now": place.open_now,
        "price": _PRICE_HINTS.get(place.price_level or 0),
        "avg_price_uzs": place.avg_price_uzs,
        "lat": round(place.lat, 5),
        "lng": round(place.lng, 5),
    }
    walk = walk_minutes_from(place, lat, lng)
    if walk is not None:
        data["walk_minutes_estimate"] = walk
    return {key: value for key, value in data.items() if value is not None}


def to_card(place: Place, lat: float | None, lng: float | None, *, sponsored: bool = False) -> PlaceCard:
    return PlaceCard(
        place_id=place.place_id,
        name=place.name,
        address=place.address,
        lat=place.lat,
        lng=place.lng,
        rating=place.rating,
        open_now=place.open_now,
        price_hint=_PRICE_HINTS.get(place.price_level or 0),
        walk_minutes=walk_minutes_from(place, lat, lng),
        sponsored=sponsored,
    )


def _matches_type(place: Place, place_type: str | None) -> bool:
    if not place_type:
        return True
    place_type = place_type.lower()
    if place_type in {"food", "restaurant", "cafe"}:
        return place.category in {"restaurant", "cafe"}
    return place.category == place_type or place_type in place.tags


def _matches_query(place: Place, query: str | None) -> bool:
    if not query:
        return True
    tokens = set(words(query))
    haystack = set(words(f"{place.name} {place.category} {' '.join(place.tags)} {place.city or ''}"))
    if tokens & haystack:
        return True
    food = {"restaurant", "cafe"}
    for category, keywords in CATEGORY_KEYWORDS.items():
        if not tokens & set(keywords):
            continue
        if place.category == category or category in place.tags:
            return True
        if category in food and place.category in food:
            return True
    return False


class PlaceSource(Protocol):
    async def search(
        self,
        query: str | None = None,
        *,
        lat: float | None = None,
        lng: float | None = None,
        radius_m: int | None = None,
        place_type: str | None = None,
        max_price_uzs: float | None = None,
        city: str | None = None,
        language: str = "en",
        limit: int = 5,
    ) -> list[Place]: ...

    async def get(self, place_id: str, language: str = "en") -> Place | None: ...


def _filter_and_rank(
    places: list[Place],
    query: str | None,
    lat: float | None,
    lng: float | None,
    radius_m: int | None,
    place_type: str | None,
    max_price_uzs: float | None,
    city: str | None,
    limit: int,
) -> list[Place]:
    wanted_city = canonical_city(city) if city else None
    selected = []
    for place in places:
        if not in_uzbekistan(place) or not _matches_type(place, place_type) or not _matches_query(place, query):
            continue
        if wanted_city and not _in_city(place, wanted_city):
            continue
        if max_price_uzs is not None and place.avg_price_uzs is not None and place.avg_price_uzs > max_price_uzs:
            continue
        if lat is not None and lng is not None and radius_m and haversine_m(lat, lng, place.lat, place.lng) > radius_m:
            continue
        selected.append(place)
    if lat is not None and lng is not None:
        selected.sort(key=lambda p: haversine_m(lat, lng, p.lat, p.lng))
    else:
        selected.sort(key=lambda p: -(p.rating or 0))
    return selected[:limit]


class MockPlaceSource:
    """Places from a local JSON fixture (development and tests only)."""

    def __init__(self, path: Path) -> None:
        raw = json.loads(path.read_text(encoding="utf-8"))
        self.places = [Place.model_validate(item) for item in raw["places"]]
        self._by_id = {place.place_id: place for place in self.places}

    async def search(self, query=None, *, lat=None, lng=None, radius_m=None, place_type=None,
                     max_price_uzs=None, city=None, language="en", limit=5) -> list[Place]:
        return _filter_and_rank(self.places, query, lat, lng, radius_m, place_type, max_price_uzs, city, limit)

    async def get(self, place_id: str, language: str = "en") -> Place | None:
        return self._by_id.get(place_id)

    async def find_by_name(self, name: str) -> Place | None:
        tokens = set(words(name))
        best = max(self.places, key=lambda p: len(tokens & set(words(p.name))), default=None)
        return best if best and tokens & set(words(best.name)) else None


class SamoBackendPlaceSource:
    """The Samo backend's published catalog. Text matching and distance filtering happen here."""

    CATEGORY_MAP = {"restaurant": "restaurant", "cafe": "restaurant", "food": "restaurant",
                    "market": "market", "museum": "museum", "landmark": "landmark",
                    "religious_site": "religious_site"}

    def __init__(self, base_url: str, cache: Cache, client: httpx.AsyncClient | None = None) -> None:
        self._base = base_url.rstrip("/") + "/api/v1"
        self._cache = cache
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(8.0, connect=3.0))

    @staticmethod
    def _from_backend(item: dict) -> Place:
        price = item.get("price_range") or {}
        avg = None
        if price.get("currency") == "UZS":
            avg = (float(price["min_amount"]) + float(price["max_amount"])) / 2
        return Place(
            place_id=str(item["place_id"]),
            name=item["name"],
            category=item["category"],
            lat=item["coordinates"]["lat"],
            lng=item["coordinates"]["lon"],
            avg_price_uzs=avg,
            tags=list((item.get("dishes") or {}).keys()),
            country="UZ",
        )

    async def _fetch(self, params: dict) -> list[Place]:
        key = make_key("samo_places", params)
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        response = await self._client.get(f"{self._base}/places", params=params)
        response.raise_for_status()
        places = [self._from_backend(item) for item in response.json().get("items", [])]
        self._cache.set(key, places, ttl_s=300)
        return places

    async def search(self, query=None, *, lat=None, lng=None, radius_m=None, place_type=None,
                     max_price_uzs=None, city=None, language="en", limit=5) -> list[Place]:
        params: dict = {"language": language if language in {"uz", "ru", "en"} else "en", "limit": 100}
        backend_category = self.CATEGORY_MAP.get((place_type or "").lower())
        if backend_category:
            params["category"] = backend_category
        places = await self._fetch(params)
        return _filter_and_rank(places, query, lat, lng, radius_m, None, max_price_uzs, city, limit)

    async def get(self, place_id: str, language: str = "en") -> Place | None:
        key = make_key("samo_place", place_id, language)
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        response = await self._client.get(f"{self._base}/places/{place_id}", params={"language": language})
        if response.status_code == 404:
            return None
        response.raise_for_status()
        place = self._from_backend(response.json())
        self._cache.set(key, place, ttl_s=300)
        return place

    async def find_by_name(self, name: str) -> Place | None:
        places = await self._fetch({"language": "en", "limit": 100})
        tokens = set(words(name))
        best = max(places, key=lambda p: len(tokens & set(words(p.name))), default=None)
        return best if best and tokens & set(words(best.name)) else None
