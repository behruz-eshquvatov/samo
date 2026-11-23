"""Geometry done in code, never by the LLM: distances, bearings and left/right/ahead/behind."""

from __future__ import annotations

import math
from typing import Literal

Side = Literal["ahead", "right", "behind", "left"]
EARTH_RADIUS_M = 6_371_000
WALK_METERS_PER_MINUTE = 80  # about 4.8 km/h
STREET_DETOUR_FACTOR = 1.3  # streets are longer than a straight line

DIRECTION_PHRASES: dict[str, dict[Side, str]] = {
    "en": {"ahead": "look straight ahead", "right": "look to your right",
           "behind": "turn around and look behind you", "left": "look to your left"},
    "ru": {"ahead": "посмотрите прямо перед собой", "right": "посмотрите направо",
           "behind": "обернитесь назад", "left": "посмотрите налево"},
    "uz": {"ahead": "to'g'riga qarang", "right": "o'ng tomoningizga qarang",
           "behind": "orqangizga o'giriling", "left": "chap tomoningizga qarang"},
    "de": {"ahead": "schauen Sie geradeaus", "right": "schauen Sie nach rechts",
           "behind": "drehen Sie sich um", "left": "schauen Sie nach links"},
    "fr": {"ahead": "regardez droit devant vous", "right": "regardez à votre droite",
           "behind": "retournez-vous", "left": "regardez à votre gauche"},
}


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance in meters."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(math.sqrt(a))


def initial_bearing_deg(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compass bearing from point 1 to point 2, 0–360 degrees (0 = north, 90 = east)."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_lambda = math.radians(lng2 - lng1)
    x = math.sin(d_lambda) * math.cos(phi2)
    y = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(d_lambda)
    return (math.degrees(math.atan2(x, y)) + 360) % 360


def relative_side(bearing_deg: float, heading_deg: float) -> Side:
    """Where a target at `bearing_deg` is for someone facing `heading_deg`."""
    relative = (bearing_deg - heading_deg + 360) % 360
    if relative < 45 or relative >= 315:
        return "ahead"
    if relative < 135:
        return "right"
    if relative < 225:
        return "behind"
    return "left"


def direction_phrase(side: Side, language: str) -> str:
    """'look to your left' in the guest's language (English if the language is unknown)."""
    return DIRECTION_PHRASES.get(language, DIRECTION_PHRASES["en"])[side]


def estimated_walk_minutes(distance_m: float) -> int:
    """Rough walking time from a straight-line distance. Labelled as an estimate wherever shown."""
    return max(1, round(distance_m * STREET_DETOUR_FACTOR / WALK_METERS_PER_MINUTE))
