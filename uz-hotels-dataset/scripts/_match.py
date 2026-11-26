"""
Shared property-name matching.

Used by 01_fetch_osm.py (seed name -> OSM `name` tag) and by 04_fetch_images.py
(affiliate feed row -> hotel_id). Keep it in one place so both pipelines apply
the same safety gates.

WHY THIS IS NOT JUST difflib
----------------------------
Raw string similarity produces false positives that are actively dangerous in a
hotel dataset - it puts one property's coordinates or photos on a different
property. Real examples from this dataset:

    Grand Mir Hotel      vs Garnet Mir Hotel       difflib 0.839  (different hotels)
    Sharq Hotel Khiva    vs Sharq Hotel Urgench    difflib 0.722  (different cities)
    Hotel Malika Bukhara vs Hotel Bukhara          difflib 0.788  (different hotels)

So a pair is GATED on tokens before similarity is considered, and rejected when:
  * each side carries a distinctive brand word the other lacks, or
  * one side has brand words and the other has none, or
  * both name a city and the cities differ.

The gate prefers a miss over a wrong match. A miss is cheap (the caller falls
back to geocoding, or leaves a placeholder); a wrong match is silent corruption.
"""
from __future__ import annotations

import difflib
import re
import unicodedata

MATCH_THRESHOLD = 0.82        # confident
MATCH_THRESHOLD_LOOSE = 0.72  # accepted
TOKEN_FUZZ = 0.80             # transliteration tolerance: varakhsha ~ varaxsha

STOPWORDS = {
    "hotel", "hostel", "guest", "house", "guesthouse", "boutique", "the",
    "inn", "b", "and", "bb", "uzbekistan", "city", "hotels", "resort", "spa",
    "apartments", "apartment", "rooms",
}

# City words are GEO tokens, not brand tokens: two properties sharing only a
# city word are not the same property.
CITY_TOKENS = {
    "khiva", "xiva", "bukhara", "buxoro", "samarkand", "samarqand", "tashkent",
    "toshkent", "fergana", "fargona", "ferghana", "kokand", "qoqon", "urgench",
    "urganch", "nukus", "termez", "termiz", "shakhrisabz", "shahrisabz",
    "navoiy", "navoi", "qarshi", "karshi", "namangan", "andijan", "andijon",
    "jizzakh", "jizzax", "nurata", "nurota", "moynaq", "muynak", "chimgan",
    "chimyon", "margilan", "margilon", "beldersay", "charvak", "chorvoq",
}


def normalize_name(name: str) -> str:
    """Lowercase, de-accent, strip punctuation."""
    s = unicodedata.normalize("NFKD", name or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.lower().replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def register_city_tokens(*labels: str) -> None:
    """Let a caller add city spellings (e.g. from cities.csv)."""
    for label in labels:
        for token in normalize_name(label).split():
            if len(token) > 2:
                CITY_TOKENS.add(token)


def tokens_of(normalized: str) -> tuple[set[str], set[str]]:
    """Split a normalized name into (brand tokens, geo tokens)."""
    brand, geo = set(), set()
    for token in normalized.split():
        if len(token) <= 2 or token in STOPWORDS:
            continue
        (geo if token in CITY_TOKENS else brand).add(token)
    return brand, geo


def similarity(a: str, b: str) -> float:
    return difflib.SequenceMatcher(None, a, b).ratio()


def _unmatched(left: set[str], right: set[str]) -> set[str]:
    """Tokens in `left` with no exact or near-exact partner in `right`."""
    out = set()
    for token in left:
        if token in right:
            continue
        if any(similarity(token, other) >= TOKEN_FUZZ for other in right):
            continue
        out.add(token)
    return out


def match_score(left_norm: str, right_norm: str) -> float:
    """Gated similarity in [0, 1]. Returns 0.0 for a rejected pair."""
    if not left_norm or not right_norm:
        return 0.0

    lb, lg = tokens_of(left_norm)
    rb, rg = tokens_of(right_norm)

    # Both names qualify themselves with a city, and the cities differ.
    if lg and rg and _unmatched(lg, rg) == lg:
        return 0.0

    if lb or rb:
        # One side carries a brand token and the other carries none.
        if not lb or not rb:
            return 0.0
        # Each side has a distinctive word the other lacks.
        if _unmatched(lb, rb) and _unmatched(rb, lb):
            return 0.0

    base = similarity(left_norm, right_norm)
    if lb and rb:
        overlap = len(lb & rb) / len(lb | rb)
        base = max(base, 0.55 * base + 0.45 * overlap)
        if lg and rg and (lg & rg):
            base = max(base, MATCH_THRESHOLD_LOOSE + 0.02)
    return base


def best_match(target_norm: str, candidates: list[str],
               *, threshold: float = MATCH_THRESHOLD_LOOSE) -> tuple[int, float]:
    """Return (index, score) of the best candidate, or (-1, 0.0)."""
    best_idx, best = -1, 0.0
    for idx, candidate in enumerate(candidates):
        score = match_score(target_norm, candidate)
        if score > best:
            best_idx, best = idx, score
    return (best_idx, best) if best >= threshold else (-1, 0.0)


def assign_feed_to_hotels(
    hotels: list[dict],
    feed_rows: list[dict],
    *,
    threshold: float = MATCH_THRESHOLD_LOOSE,
) -> tuple[dict[str, int], int]:
    """
    Assign supplier feed rows to hotels ONE-TO-ONE.

    `hotels`    : dicts with hotel_id, hotel_name, city
    `feed_rows` : dicts with name, city (city may be empty)
    returns     : ({hotel_id: feed_index}, number_of_rejected_weaker_claims)

    Matching each hotel independently is unsafe for two reasons, both of which
    silently put one property's photos on another:

    1. Several hotels can clear the threshold against the SAME feed row.
       "Hotel Jipek Joli" and "Jipek Joli Inn" are two different Nukus
       properties; a per-hotel loop hands both the same pictures. Scoring every
       pair, sorting by confidence and assigning greedily lets the strongest
       claim take the row while the weaker keeps its placeholder.

    2. Dropping the city from the comparison throws away the matcher's city
       gate, so "Sharq Hotel" from Urgench matches "Sharq Hotel Khiva". The
       feed row's city is therefore folded into the compared string whenever
       it has one; a name-only comparison is used only for feed rows that
       carry no city at all.
    """
    feed_norms: list[tuple[str, bool]] = []
    for row in feed_rows:
        has_city = bool((row.get("city") or "").strip())
        label = f"{row.get('name', '')} {row.get('city', '')}".strip() \
            if has_city else row.get("name", "")
        feed_norms.append((normalize_name(label), has_city))

    scored: list[tuple[float, str, int]] = []
    for hotel in hotels:
        with_city = normalize_name(f"{hotel['hotel_name']} {hotel['city']}")
        name_only = normalize_name(hotel["hotel_name"])
        for idx, (feed_norm, has_city) in enumerate(feed_norms):
            score = match_score(with_city if has_city else name_only, feed_norm)
            if score >= threshold:
                scored.append((score, hotel["hotel_id"], idx))

    # Deterministic: highest score first, ties broken by stable keys.
    scored.sort(key=lambda t: (-t[0], t[1], t[2]))

    assignment: dict[str, int] = {}
    taken: set[int] = set()
    contested = 0
    for _score, hotel_id, idx in scored:
        if hotel_id in assignment or idx in taken:
            contested += 1
            continue
        assignment[hotel_id] = idx
        taken.add(idx)
    return assignment, contested
