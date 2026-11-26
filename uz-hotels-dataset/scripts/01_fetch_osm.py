#!/usr/bin/env python3
"""
01_fetch_osm.py - resolve coordinates, addresses, amenities and star classes
from OpenStreetMap via the Overpass API, and optionally DISCOVER additional
properties that are in OSM but not in the seed list.

Run this on a machine with normal internet access.

    python 01_fetch_osm.py                      # match seed rows only
    python 01_fetch_osm.py --add-unmatched      # also append new OSM properties
    python 01_fetch_osm.py --city khiva --city bukhara
    python 01_fetch_osm.py --dry-run            # fetch + report, write nothing

What it writes back into data/hotels.csv:
    latitude, longitude, geo_source=osm, geo_precision, geocode_status=resolved,
    osm_type, osm_id, last_verified
    address        - only when currently empty (OTA-sourced addresses win)
    amenities      - only when currently empty or amenities_source=pending
    hotel_class    - only when hotel_class_source=estimated and OSM has `stars`

Raw Overpass responses are cached under data/_cache/ so re-runs are free.
Please be a good Overpass citizen: the default 1 request per city with a 5s
pause is well inside the public instance's fair-use policy.

LICENCE NOTE: OpenStreetMap data is © OpenStreetMap contributors, licensed
ODbL 1.0. If you ship this dataset you must attribute OSM and keep derived
geodata under ODbL. See SOURCES.md.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
import time
from datetime import date
from pathlib import Path
from urllib.parse import urlencode

try:
    import requests
except ImportError:
    sys.exit("pip install requests")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _seed import CITIES, CITY_CODE  # noqa: E402
from _match import (  # noqa: E402
    MATCH_THRESHOLD, MATCH_THRESHOLD_LOOSE, match_score, normalize_name,
    register_city_tokens,
)

# Teach the matcher every city spelling this dataset uses.
for _display, _uz, *_rest in CITIES.values():
    register_city_tokens(_display, _uz)

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CACHE = DATA / "_cache"

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
USER_AGENT = "uz-hotels-dataset/1.0 (local research build; contact: you@example.com)"
TOURISM_RE = r"^(hotel|hostel|guest_house|motel|apartment|chalet|resort)$"

# Larger cities need a wider search radius (metres).
RADIUS = {"tashkent": 28000, "samarkand": 16000, "bukhara": 16000,
          "fergana": 14000, "nukus": 12000, "urgench": 12000}
DEFAULT_RADIUS = 11000

OSM_TO_TYPE = {
    "hotel": "hotel", "hostel": "hostel", "guest_house": "guest_house",
    "motel": "hotel", "apartment": "guest_house", "chalet": "resort",
    "resort": "resort",
}

# OSM tag -> amenity token (see data/amenities_vocab.csv)
TAG_AMENITIES: list[tuple[str, str, str]] = [
    # (tag key, accepted value regex, token)
    ("internet_access", r"^(wlan|yes|wired|terminal)$", "wifi"),
    ("parking", r"^(yes|surface|underground|multi-storey)$", "parking"),
    ("restaurant", r"^yes$", "restaurant"),
    ("bar", r"^yes$", "bar"),
    ("breakfast", r"^(yes|included)$", "breakfast"),
    ("swimming_pool", r"^outdoor$", "outdoor_swimming_pool"),
    ("swimming_pool", r"^indoor$", "indoor_swimming_pool"),
    ("swimming_pool", r"^yes$", "swimming_pool"),
    ("sauna", r"^yes$", "sauna"),
    ("spa", r"^yes$", "spa"),
    ("air_conditioning", r"^yes$", "air_conditioning"),
    ("garden", r"^yes$", "garden"),
    ("terrace", r"^yes$", "terrace"),
    ("wheelchair", r"^(yes|limited)$", "wheelchair_accessible"),
    ("dog", r"^yes$", "pets_allowed"),
    ("reception", r"^24/7$", "24h_reception"),
    ("fitness_centre", r"^yes$", "fitness"),
    ("laundry_service", r"^yes$", "laundry"),
]


# --------------------------------------------------------------------------- #
# --------------------------------------------------------------------------- #
def overpass_query(lat: float, lon: float, radius: int) -> str:
    return (
        f"[out:json][timeout:180];"
        f'nwr["tourism"~"{TOURISM_RE}"](around:{radius},{lat},{lon});'
        f"out center tags;"
    )


def fetch_city(city_key: str, *, refresh: bool, pause: float) -> list[dict]:
    display, _uz, _reg, _rc, lat, lon, _m, _q = CITIES[city_key]
    radius = RADIUS.get(city_key, DEFAULT_RADIUS)
    CACHE.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE / f"overpass_{city_key}_{radius}.json"

    if cache_file.exists() and not refresh:
        print(f"  [{display}] using cache {cache_file.name}")
        return json.loads(cache_file.read_text(encoding="utf-8")).get("elements", [])

    query = overpass_query(lat, lon, radius)
    last_error = None
    for endpoint in OVERPASS_ENDPOINTS:
        try:
            print(f"  [{display}] querying {endpoint.split('/')[2]} (r={radius}m)...")
            resp = requests.post(
                endpoint, data={"data": query},
                headers={"User-Agent": USER_AGENT}, timeout=240,
            )
            resp.raise_for_status()
            payload = resp.json()
            cache_file.write_text(json.dumps(payload), encoding="utf-8")
            elements = payload.get("elements", [])
            print(f"  [{display}] {len(elements)} OSM accommodation features")
            time.sleep(pause)
            return elements
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            print(f"  [{display}] {endpoint.split('/')[2]} failed: {exc}")
            time.sleep(pause)
    print(f"  [{display}] ALL endpoints failed ({last_error}); skipping")
    return []


def element_coords(el: dict) -> tuple[str, str, str]:
    """Return (lat, lon, precision)."""
    if el.get("type") == "node" and "lat" in el:
        return f"{el['lat']:.6f}", f"{el['lon']:.6f}", "node"
    center = el.get("center") or {}
    if "lat" in center:
        return f"{center['lat']:.6f}", f"{center['lon']:.6f}", "way_centroid"
    return "", "", ""


def element_address(tags: dict) -> str:
    street = tags.get("addr:street", "")
    number = tags.get("addr:housenumber", "")
    parts = [" ".join(p for p in [street, number] if p).strip(),
             tags.get("addr:city", ""), tags.get("addr:postcode", "")]
    joined = ", ".join(p for p in parts if p)
    return joined or tags.get("addr:full", "")


def element_amenities(tags: dict) -> str:
    found: list[str] = []
    for key, pattern, token in TAG_AMENITIES:
        value = tags.get(key)
        if value and re.match(pattern, str(value).strip().lower()):
            if token not in found:
                found.append(token)
    return "|".join(found)


# --------------------------------------------------------------------------- #
def load_hotels() -> tuple[list[dict], list[str]]:
    path = DATA / "hotels.csv"
    if not path.exists():
        sys.exit("data/hotels.csv not found - run 00_build_seed.py first")
    with path.open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        return list(reader), list(reader.fieldnames or [])


def save_hotels(rows: list[dict], columns: list[str]) -> None:
    with (DATA / "hotels.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--city", action="append", dest="cities",
                    help="restrict to these city_keys (repeatable)")
    ap.add_argument("--add-unmatched", action="store_true",
                    help="append OSM properties that matched no seed row")
    ap.add_argument("--min-unmatched-reviewable", action="store_true",
                    help="with --add-unmatched, only add features that have a name")
    ap.add_argument("--refresh", action="store_true", help="ignore the cache")
    ap.add_argument("--dry-run", action="store_true", help="write nothing")
    ap.add_argument("--pause", type=float, default=5.0,
                    help="seconds between Overpass requests (default 5)")
    args = ap.parse_args()

    hotels, columns = load_hotels()
    city_keys = args.cities or list(CITIES.keys())
    unknown = [c for c in city_keys if c not in CITIES]
    if unknown:
        sys.exit(f"unknown city_key(s): {', '.join(unknown)}")

    display_to_key = {v[0]: k for k, v in CITIES.items()}
    by_city: dict[str, list[dict]] = {}
    for row in hotels:
        by_city.setdefault(display_to_key.get(row["city"], ""), []).append(row)

    today = date.today().isoformat()
    stats = {"resolved": 0, "already": 0, "unmatched_seed": 0,
             "added": 0, "class_filled": 0, "amenities_filled": 0,
             "address_filled": 0}
    discovered: list[dict] = []

    for city_key in city_keys:
        display = CITIES[city_key][0]
        seed_rows = by_city.get(city_key, [])
        elements = fetch_city(city_key, refresh=args.refresh, pause=args.pause)
        if not elements:
            continue

        candidates = []
        for el in elements:
            tags = el.get("tags") or {}
            name = (tags.get("name") or tags.get("name:en")
                    or tags.get("int_name") or "")
            lat, lon, precision = element_coords(el)
            if not lat:
                continue
            candidates.append({
                "el": el, "tags": tags, "name": name,
                "norm": normalize_name(name),
                "lat": lat, "lon": lon, "precision": precision,
            })

        used: set[int] = set()
        for row in seed_rows:
            if row.get("latitude") and row.get("longitude"):
                stats["already"] += 1
                continue
            seed_norm = row.get("name_normalized") or normalize_name(row["hotel_name"])
            best, best_score, best_idx = None, 0.0, -1
            for idx, cand in enumerate(candidates):
                if idx in used or not cand["norm"]:
                    continue
                score = match_score(seed_norm, cand["norm"])
                if score > best_score:
                    best, best_score, best_idx = cand, score, idx

            if not best or best_score < MATCH_THRESHOLD_LOOSE:
                stats["unmatched_seed"] += 1
                row["geocode_status"] = "osm_no_match"
                continue

            used.add(best_idx)
            tags = best["tags"]
            row["latitude"] = best["lat"]
            row["longitude"] = best["lon"]
            row["geo_source"] = "osm"
            row["geo_precision"] = best["precision"]
            row["geocode_status"] = "resolved"
            row["osm_type"] = best["el"].get("type", "")
            row["osm_id"] = str(best["el"].get("id", ""))
            row["last_verified"] = today
            row["match_score"] = f"{best_score:.3f}"
            row["osm_matched_name"] = best["name"]
            stats["resolved"] += 1

            address = element_address(tags)
            if address and not (row.get("address") or "").strip():
                row["address"] = address
                row["address_source"] = "osm"
                stats["address_filled"] += 1

            amenities = element_amenities(tags)
            if amenities and (not (row.get("amenities") or "").strip()
                              or row.get("amenities_source") == "pending"):
                row["amenities"] = amenities
                row["amenities_source"] = "osm"
                stats["amenities_filled"] += 1

            stars = (tags.get("stars") or "").strip()
            if (stars.isdigit() and 1 <= int(stars) <= 5
                    and row.get("hotel_class_source") == "estimated"):
                row["hotel_class"] = stars
                row["hotel_class_source"] = "osm_stars"
                stats["class_filled"] += 1

        if args.add_unmatched:
            existing = len([r for r in by_city.get(city_key, [])])
            seq = existing
            for idx, cand in enumerate(candidates):
                if idx in used:
                    continue
                if not cand["name"] and args.min_unmatched_reviewable:
                    continue
                if not cand["name"]:
                    continue  # unnamed features are useless in a hotel list
                # Skip if it duplicates a seed name we already have.
                if any(match_score(cand["norm"],
                                   r.get("name_normalized") or "") >= MATCH_THRESHOLD
                       for r in by_city.get(city_key, [])):
                    continue
                seq += 1
                tags = cand["tags"]
                d = CITIES[city_key]
                stars = (tags.get("stars") or "").strip()
                discovered.append({
                    "hotel_id": f"uz-{CITY_CODE[city_key]}-{seq:03d}",
                    "hotel_name": cand["name"],
                    "name_normalized": cand["norm"],
                    "city": d[0], "city_uz": d[1], "region": d[2],
                    "region_code": d[3], "country": "Uzbekistan",
                    "hotel_type": OSM_TO_TYPE.get(tags.get("tourism", ""), "hotel"),
                    "hotel_class": stars if stars.isdigit() else "",
                    "hotel_class_source": "osm_stars" if stars.isdigit() else "unknown",
                    "latitude": cand["lat"], "longitude": cand["lon"],
                    "geo_source": "osm", "geo_precision": cand["precision"],
                    "geocode_status": "resolved",
                    "address": element_address(tags),
                    "address_source": "osm" if element_address(tags) else "pending",
                    "amenities": element_amenities(tags),
                    "amenities_source": "osm" if element_amenities(tags) else "pending",
                    "booking_url": "", "booking_url_type": "none",
                    "osm_type": cand["el"].get("type", ""),
                    "osm_id": str(cand["el"].get("id", "")),
                    "image_count": 0,
                    "last_verified": today,
                    "data_version": "1.0.0",
                    "discovered_from": "osm",
                })
                stats["added"] += 1

    for extra in ("match_score", "osm_matched_name", "discovered_from"):
        if extra not in columns:
            columns.append(extra)

    print("\n--- summary ---")
    for key, value in stats.items():
        print(f"  {key:22s} {value}")

    if args.dry_run:
        print("\n--dry-run: nothing written.")
        return 0

    save_hotels(hotels + discovered, columns)
    print(f"\nwrote data/hotels.csv ({len(hotels) + len(discovered)} rows)")
    if stats["unmatched_seed"]:
        print(f"{stats['unmatched_seed']} seed rows had no OSM match "
              f"(geocode_status=osm_no_match) -> run 02_geocode_gaps.py")
    if discovered:
        print(f"{len(discovered)} new properties discovered from OSM. "
              f"Re-run 03_make_placeholders.py to give them images.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
