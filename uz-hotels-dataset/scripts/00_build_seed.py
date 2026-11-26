#!/usr/bin/env python3
"""
00_build_seed.py - generate the CSV tables from scripts/_seed.py.

Non-destructive: anything the fetchers resolved on a previous run (coordinates,
OSM addresses/amenities, phone, website, distances, fetched review scores) is
PRESERVED. Use --force-reset to discard it and start clean.

    python 00_build_seed.py
    python 00_build_seed.py --force-reset

Tables written to data/:
    hotels.csv          one row per property, with a review consensus folded in
    hotel_rates.csv     reference nightly/total price in UZS
    hotel_reviews.csv   one row per (hotel, source) review observation
    cities.csv          city/region lookup + centroids
    landmarks.csv       sight anchors used for distance_to_landmark_m
    price_tiers.csv     tier thresholds
    amenities_vocab.csv controlled vocabulary
"""
from __future__ import annotations

import argparse
import csv
import re
import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _reviews import aggregate as aggregate_reviews  # noqa: E402
from _seed import (  # noqa: E402
    AMENITY_VOCAB, CITIES, CITY_CODE, CLASS_BANDS_USD,
    COUNTRY, DATA_VERSION, FX, HOTELS, LANDMARKS, REVIEW_OBSERVATIONS,
    SNAPSHOT, TIER_THRESHOLDS, TYPE_BANDS_USD,
)

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

HOTEL_COLUMNS = [
    "hotel_id", "hotel_name", "name_normalized",
    "city", "city_uz", "region", "region_code", "tourism_area", "country",
    "hotel_type", "hotel_class", "hotel_class_source",
    "latitude", "longitude", "geo_source", "geo_precision", "geocode_status",
    "address", "address_source", "amenities", "amenities_source",
    "phone", "website",
    "review_score", "review_count", "review_sources", "review_source_count",
    "review_score_min", "review_score_max", "review_confidence", "review_status",
    "distance_to_centre_m", "nearest_landmark", "distance_to_landmark_m",
    "price_tier", "nightly_price_uzs",
    "booking_url", "booking_url_type", "osm_type", "osm_id",
    "last_verified", "data_version",
]

RATE_COLUMNS = [
    "rate_id", "hotel_id", "price_tier", "nightly_price_uzs",
    "nightly_price_uzs_min", "nightly_price_uzs_max", "total_stay_price_uzs",
    "nights", "sample_check_in", "sample_check_out", "currency",
    "nightly_price_usd", "fx_rate_usd_uzs", "fx_as_of", "is_estimate",
    "basis", "snapshot_date", "source_note",
]

REVIEW_COLUMNS = [
    "observation_id", "hotel_id", "hotel_name", "source",
    "review_score", "score_scale", "review_count", "as_of",
    "collected_via", "includes_text", "note",
]

PRESERVE_IF_SET = [
    "latitude", "longitude", "geo_source", "geo_precision", "geocode_status",
    "phone", "website", "osm_type", "osm_id", "last_verified",
    "distance_to_centre_m", "nearest_landmark", "distance_to_landmark_m",
]


# --------------------------------------------------------------------------- #
def normalize_name(name: str) -> str:
    s = unicodedata.normalize("NFKD", name or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.lower().replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def band_for(hotel_type: str, hotel_class: int) -> tuple[int, int, int]:
    if hotel_type in TYPE_BANDS_USD:
        return TYPE_BANDS_USD[hotel_type]
    if hotel_class in CLASS_BANDS_USD:
        return CLASS_BANDS_USD[hotel_class]
    return TYPE_BANDS_USD["guest_house"]


def tier_for(nightly_uzs: float) -> str:
    for ceiling, name in TIER_THRESHOLDS:
        if nightly_uzs < ceiling:
            return name
    return TIER_THRESHOLDS[-1][1]


def round_uzs(value: float) -> int:
    return int(round(value / 5000.0) * 5000)


def booking_search_url(name: str, city: str) -> str:
    from urllib.parse import quote_plus
    return ("https://www.booking.com/searchresults.html?ss="
            + quote_plus(f"{name} {city} Uzbekistan"))


def read_existing(path: Path, key: str) -> dict[str, dict]:
    if not path.exists():
        return {}
    with path.open(newline="", encoding="utf-8") as fh:
        return {r[key]: r for r in csv.DictReader(fh) if r.get(key)}


def write_csv(path: Path, columns: list[str], rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    print(f"  wrote {path.relative_to(ROOT)}  ({len(rows)} rows)")


# --------------------------------------------------------------------------- #
def build_hotels(force_reset: bool) -> tuple[list[dict], list[dict]]:
    prior = {} if force_reset else read_existing(DATA / "hotels.csv", "hotel_id")
    counters: dict[str, int] = {}
    hotels: list[dict] = []
    reviews: list[dict] = []
    seen: set[tuple[str, str]] = set()
    unused_reviews = set(REVIEW_OBSERVATIONS)

    for name, city_key, htype, hclass, class_source, address, amenities in HOTELS:
        if city_key not in CITIES:
            raise KeyError(f"unknown city_key {city_key!r} for {name!r}")
        display, city_uz, region, region_code, _lat, _lon, _mult, area = CITIES[city_key]

        key = (normalize_name(name), city_key)
        if key in seen:
            print(f"  ! duplicate skipped: {name} ({display})")
            continue
        seen.add(key)

        counters[city_key] = counters.get(city_key, 0) + 1
        hotel_id = f"uz-{CITY_CODE[city_key]}-{counters[city_key]:03d}"
        old = prior.get(hotel_id, {})
        has_geo = bool((old.get("latitude") or "").strip()
                       and (old.get("longitude") or "").strip())

        row = {
            "hotel_id": hotel_id,
            "hotel_name": name,
            "name_normalized": normalize_name(name),
            "city": display, "city_uz": city_uz, "region": region,
            "region_code": region_code, "tourism_area": area, "country": COUNTRY,
            "hotel_type": htype,
            "hotel_class": hclass if hclass else "",
            "hotel_class_source": class_source,
            "geocode_status": "pending",
            "address": address,
            "address_source": "ota_listing" if address else "pending",
            "amenities": amenities,
            "amenities_source": "ota_listing" if amenities else "pending",
            "booking_url": booking_search_url(name, display),
            "booking_url_type": "search",
            "data_version": DATA_VERSION,
        }
        for column in PRESERVE_IF_SET:
            value = (old.get(column) or "").strip()
            if value:
                row[column] = value
        if has_geo and not row.get("geocode_status"):
            row["geocode_status"] = "resolved"
        # OSM-resolved address/amenities outrank the seed's blank
        for column, source_col in (("address", "address_source"),
                                   ("amenities", "amenities_source")):
            if (old.get(column) or "").strip() and not row[column]:
                row[column] = old[column]
                row[source_col] = old.get(source_col, "osm")

        observations = REVIEW_OBSERVATIONS.get(name, [])
        unused_reviews.discard(name)
        row.update(aggregate_reviews(observations))

        for index, (source, score, count) in enumerate(observations, 1):
            reviews.append({
                "observation_id": f"{hotel_id}-rv{index:02d}",
                "hotel_id": hotel_id,
                "hotel_name": name,
                "source": source,
                "review_score": score,
                "score_scale": "0-10",
                "review_count": count if count is not None else "",
                "as_of": SNAPSHOT["snapshot_date"],
                "collected_via": "public_listing_page",
                "includes_text": 0,
                "note": "Aggregate score only. No review text is stored - "
                        "review prose is the author's copyright.",
            })
        hotels.append(row)

    for name in sorted(unused_reviews):
        print(f"  ! review observation for unknown hotel: {name!r}")
    return hotels, reviews


_CITY_BY_DISPLAY = {v[0]: k for k, v in CITIES.items()}


def build_rates(hotels: list[dict]) -> list[dict]:
    fx, nights = FX["rate"], SNAPSHOT["nights"]
    rows = []
    for h in hotels:
        mult = CITIES[_CITY_BY_DISPLAY[h["city"]]][6]
        hclass = int(h["hotel_class"]) if h["hotel_class"] else 0
        lo, mid, hi = band_for(h["hotel_type"], hclass)
        n_min, n_mid, n_max = (round_uzs(v * mult * fx) for v in (lo, mid, hi))
        tier = tier_for(n_mid)
        # Mirror onto hotels.csv so the app can sort without a join.
        h["price_tier"], h["nightly_price_uzs"] = tier, n_mid
        rows.append({
            "rate_id": f"{h['hotel_id']}-r1", "hotel_id": h["hotel_id"],
            "price_tier": tier, "nightly_price_uzs": n_mid,
            "nightly_price_uzs_min": n_min, "nightly_price_uzs_max": n_max,
            "total_stay_price_uzs": n_mid * nights, "nights": nights,
            "sample_check_in": SNAPSHOT["sample_check_in"],
            "sample_check_out": SNAPSHOT["sample_check_out"],
            "currency": "UZS", "nightly_price_usd": round(mid * mult, 2),
            "fx_rate_usd_uzs": fx, "fx_as_of": FX["as_of"], "is_estimate": 1,
            "basis": "per_dorm_bed" if h["hotel_type"] == "hostel"
                     else "per_room_per_night",
            "snapshot_date": SNAPSHOT["snapshot_date"],
            "source_note": "Reference band from published 2026 market ranges "
                           "(SOURCES.md). Not a live quote; excludes taxes.",
        })
    return rows


def build_cities(hotels: list[dict]) -> list[dict]:
    counts: dict[str, int] = {}
    for h in hotels:
        k = _CITY_BY_DISPLAY[h["city"]]
        counts[k] = counts.get(k, 0) + 1
    return [{
        "city_key": key, "city": d[0], "city_uz": d[1], "region": d[2],
        "region_code": d[3], "tourism_area": d[7], "country": COUNTRY,
        "lat_center": d[4], "lon_center": d[5], "price_multiplier": d[6],
        "hotel_count": counts.get(key, 0),
        "centroid_note": "Search/map anchor only; never a property coordinate.",
    } for key, d in CITIES.items()]


def build_landmarks() -> list[dict]:
    rows = []
    for city_key, entries in LANDMARKS.items():
        for index, (name, lat, lon) in enumerate(entries, 1):
            rows.append({
                "landmark_id": f"{CITY_CODE[city_key]}-lm{index:02d}",
                "city_key": city_key, "city": CITIES[city_key][0],
                "landmark_name": name, "latitude": lat, "longitude": lon,
                "source": "well-known sight anchor",
                "note": "Used only for distance_to_landmark_m. Re-verify with "
                        "03_enrich_distances.py --verify-landmarks.",
            })
    return rows


def build_tiers() -> list[dict]:
    fx, rows, lower = FX["rate"], [], 0
    descriptions = {
        "budget": "Hostels, guesthouses and 2-star properties.",
        "midscale": "Most 3-star city hotels and family boutique properties.",
        "upscale": "4-star and strong boutique/heritage properties.",
        "luxury": "5-star and international-chain flagships.",
    }
    for ceiling, name in TIER_THRESHOLDS:
        upper = None if ceiling == float("inf") else int(ceiling)
        rows.append({
            "tier": name, "min_uzs": lower,
            "max_uzs": "" if upper is None else upper,
            "min_usd_approx": round(lower / fx, 2),
            "max_usd_approx": "" if upper is None else round(upper / fx, 2),
            "fx_rate_usd_uzs": fx, "fx_as_of": FX["as_of"],
            "description": descriptions.get(name, ""),
        })
        lower = upper if upper is not None else lower
    return rows


# --------------------------------------------------------------------------- #
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force-reset", action="store_true")
    args = ap.parse_args()

    DATA.mkdir(parents=True, exist_ok=True)
    print("Building Uzbekistan hotels dataset v2 (Tashkent / Samarkand / "
          "Bukhara / Khorezm)...")

    hotels, reviews = build_hotels(args.force_reset)
    rates = build_rates(hotels)          # also stamps tier/price onto hotels

    write_csv(DATA / "hotels.csv", HOTEL_COLUMNS, hotels)
    write_csv(DATA / "hotel_rates.csv", RATE_COLUMNS, rates)
    write_csv(DATA / "hotel_reviews.csv", REVIEW_COLUMNS, reviews)

    cities = build_cities(hotels)
    write_csv(DATA / "cities.csv", list(cities[0].keys()), cities)
    landmarks = build_landmarks()
    write_csv(DATA / "landmarks.csv", list(landmarks[0].keys()), landmarks)
    tiers = build_tiers()
    write_csv(DATA / "price_tiers.csv", list(tiers[0].keys()), tiers)
    write_csv(DATA / "amenities_vocab.csv", ["token", "label", "osm_hint"],
              [{"token": t, "label": l, "osm_hint": h} for t, l, h in AMENITY_VOCAB])

    pending_geo = sum(1 for h in hotels if not (h.get("latitude") or "").strip())
    with_reviews = sum(1 for h in hotels if h["review_status"] == "seeded")
    print(f"\n{len(hotels)} properties across {len(CITIES)} cities "
          f"({len({h['tourism_area'] for h in hotels})} tourism areas).")
    print(f"{with_reviews} have a sourced review score, "
          f"{len(hotels) - with_reviews} pending -> 04_fetch_reviews.py")
    print(f"{pending_geo} need coordinates -> 01_fetch_osm.py")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
