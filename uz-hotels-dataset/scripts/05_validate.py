#!/usr/bin/env python3
"""
05_validate.py - integrity checks. Exits non-zero on ERRORs.

    python 05_validate.py
    python 05_validate.py --strict     # warnings fail too

Checks
  structure  required columns present in every table
  keys       hotel_id unique; rates and review observations reference a real hotel
  taxonomy   city/region match cities.csv; class 1-5 or blank; amenity tokens
             in the vocabulary; tourism_area is one of the four in scope
  geo        coordinates parse, sit inside Uzbekistan, sit within a sane radius
             of their city, and no two hotels share an exact coordinate
  pricing    positive, min<=mid<=max, total = nightly x nights, tier agrees
             with price_tiers.csv, and hotels.csv mirrors hotel_rates.csv
  reviews    scores in range, counts non-negative, NO review text stored,
             and - the important one - the consensus on hotels.csv is
             RECOMPUTED from hotel_reviews.csv and must match, so the two
             tables can never silently drift apart
  distances  non-negative, and recomputed from the coordinates where present
"""
from __future__ import annotations

import argparse
import csv
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _reviews import aggregate, confidence_for  # noqa: E402
from _seed import CITIES, LANDMARKS  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

UZ_BBOX = (37.1, 55.9, 45.7, 73.2)
MAX_KM = {"tashkent": 40.0, "samarkand": 30.0, "bukhara": 30.0,
          "khiva": 25.0, "urgench": 25.0}
DEFAULT_MAX_KM = 25.0
IN_SCOPE_AREAS = {"Tashkent", "Samarkand", "Bukhara", "Khorezm"}
DISTANCE_TOLERANCE_M = 50

REQUIRED = {
    "hotels.csv": ["hotel_id", "hotel_name", "city", "region", "hotel_class",
                   "latitude", "longitude", "address", "amenities",
                   "review_score", "review_count", "review_confidence",
                   "price_tier", "nightly_price_uzs", "booking_url"],
    "hotel_rates.csv": ["rate_id", "hotel_id", "nightly_price_uzs",
                        "total_stay_price_uzs", "sample_check_in",
                        "sample_check_out", "price_tier"],
    "hotel_reviews.csv": ["observation_id", "hotel_id", "source",
                          "review_score", "score_scale", "review_count",
                          "includes_text"],
    "cities.csv": ["city_key", "city", "region", "lat_center", "lon_center"],
    "landmarks.csv": ["landmark_id", "city_key", "landmark_name",
                      "latitude", "longitude"],
    "price_tiers.csv": ["tier", "min_uzs", "max_uzs"],
    "amenities_vocab.csv": ["token", "label"],
}

errors: list[str] = []
warnings: list[str] = []


def err(msg: str) -> None:
    errors.append(msg)


def warn(msg: str) -> None:
    warnings.append(msg)


def load(name: str) -> list[dict]:
    path = DATA / name
    if not path.exists():
        err(f"[structure] missing table: data/{name}")
        return []
    with path.open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        rows = list(reader)
        have = set(reader.fieldnames or [])
    for column in REQUIRED.get(name, []):
        if column not in have:
            err(f"[structure] data/{name} missing required column {column!r}")
    return rows


def haversine_m(lat1, lon1, lat2, lon2) -> float:
    r = 6371008.8
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = (math.sin((p2 - p1) / 2) ** 2
         + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2)
    return 2 * r * math.asin(math.sqrt(a))


def as_float(value):
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return None


def as_int(value):
    try:
        return int(float(str(value).strip()))
    except (TypeError, ValueError):
        return None


# --------------------------------------------------------------------------- #
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--strict", action="store_true")
    args = ap.parse_args()

    hotels = load("hotels.csv")
    rates = load("hotel_rates.csv")
    observations = load("hotel_reviews.csv")
    cities = load("cities.csv")
    landmarks = load("landmarks.csv")
    tiers = load("price_tiers.csv")
    vocab = load("amenities_vocab.csv")
    if not hotels:
        print("FATAL: no hotels.csv rows")
        return 2

    city_by_display = {c["city"]: c for c in cities}
    display_to_key = {v[0]: k for k, v in CITIES.items()}
    valid_tokens = {v["token"] for v in vocab}

    # ----- keys ------------------------------------------------------------ #
    ids, dupes = set(), set()
    for h in hotels:
        hid = h["hotel_id"].strip()
        if not hid:
            err("[keys] a hotels.csv row has an empty hotel_id")
        elif hid in ids:
            dupes.add(hid)
        ids.add(hid)
        if not h["hotel_name"].strip():
            err(f"[keys] {hid} has an empty hotel_name")
    for hid in sorted(dupes):
        err(f"[keys] duplicate hotel_id: {hid}")

    seen_names = {}
    for h in hotels:
        key = ((h.get("name_normalized") or h["hotel_name"]).lower(), h["city"])
        if key in seen_names:
            warn(f"[keys] possible duplicate property: {h['hotel_name']} "
                 f"({h['city']}) -> {h['hotel_id']} and {seen_names[key]}")
        seen_names[key] = h["hotel_id"]

    # ----- taxonomy -------------------------------------------------------- #
    for h in hotels:
        hid = h["hotel_id"]
        if h["city"] not in city_by_display:
            err(f"[taxonomy] {hid}: city {h['city']!r} not in cities.csv")
        elif h["region"] != city_by_display[h["city"]]["region"]:
            err(f"[taxonomy] {hid}: region {h['region']!r} != cities.csv "
                f"({city_by_display[h['city']]['region']!r})")
        area = (h.get("tourism_area") or "").strip()
        if area and area not in IN_SCOPE_AREAS:
            err(f"[taxonomy] {hid}: tourism_area {area!r} is out of scope "
                f"(expected one of {sorted(IN_SCOPE_AREAS)})")
        hclass = (h.get("hotel_class") or "").strip()
        if hclass and (not hclass.isdigit() or not 1 <= int(hclass) <= 5):
            err(f"[taxonomy] {hid}: hotel_class {hclass!r} not blank or 1-5")
        for token in (h.get("amenities") or "").split("|"):
            token = token.strip()
            if token and token not in valid_tokens:
                warn(f"[taxonomy] {hid}: amenity {token!r} not in vocabulary")

    # ----- geo ------------------------------------------------------------- #
    coords: dict[tuple[str, str], str] = {}
    resolved = 0
    hotel_coords: dict[str, tuple[float, float]] = {}
    for h in hotels:
        hid = h["hotel_id"]
        lat_raw = (h.get("latitude") or "").strip()
        lon_raw = (h.get("longitude") or "").strip()
        if not lat_raw and not lon_raw:
            continue
        if bool(lat_raw) != bool(lon_raw):
            err(f"[geo] {hid}: only one of latitude/longitude is set")
            continue
        lat, lon = as_float(lat_raw), as_float(lon_raw)
        if lat is None or lon is None:
            err(f"[geo] {hid}: latitude/longitude are not numeric")
            continue
        resolved += 1
        if not (UZ_BBOX[0] <= lat <= UZ_BBOX[2] and UZ_BBOX[1] <= lon <= UZ_BBOX[3]):
            err(f"[geo] {hid}: {lat},{lon} is outside Uzbekistan")
            continue
        hotel_coords[hid] = (lat, lon)
        city_key = display_to_key.get(h["city"], "")
        if city_key:
            clat, clon = CITIES[city_key][4], CITIES[city_key][5]
            km = haversine_m(clat, clon, lat, lon) / 1000.0
            if km > MAX_KM.get(city_key, DEFAULT_MAX_KM):
                err(f"[geo] {hid} ({h['hotel_name']}): {km:.1f}km from "
                    f"{h['city']} centre - likely a bad match")
        key = (f"{lat:.6f}", f"{lon:.6f}")
        if key in coords:
            warn(f"[geo] {hid} shares exact coordinates with {coords[key]}")
        coords[key] = hid

    # ----- distances ------------------------------------------------------- #
    landmarks_by_city: dict[str, list[dict]] = {}
    for lm in landmarks:
        landmarks_by_city.setdefault(lm["city_key"], []).append(lm)

    for h in hotels:
        hid = h["hotel_id"]
        for column in ("distance_to_centre_m", "distance_to_landmark_m"):
            value = (h.get(column) or "").strip()
            if value and (as_float(value) is None or as_float(value) < 0):
                err(f"[distances] {hid}: {column}={value!r} is not a "
                    f"non-negative number")
        if hid not in hotel_coords:
            continue
        lat, lon = hotel_coords[hid]
        city_key = display_to_key.get(h["city"], "")
        stated = as_float(h.get("distance_to_centre_m"))
        if stated is not None and city_key:
            expected = haversine_m(lat, lon, CITIES[city_key][4], CITIES[city_key][5])
            if abs(expected - stated) > DISTANCE_TOLERANCE_M:
                err(f"[distances] {hid}: distance_to_centre_m={stated:.0f} but "
                    f"coordinates give {expected:.0f}")
        stated_lm = as_float(h.get("distance_to_landmark_m"))
        named = (h.get("nearest_landmark") or "").strip()
        if stated_lm is not None and named and city_key:
            match = next((lm for lm in landmarks_by_city.get(city_key, [])
                          if lm["landmark_name"] == named), None)
            if match is None:
                err(f"[distances] {hid}: nearest_landmark {named!r} is not a "
                    f"landmark of {h['city']}")
            else:
                expected = haversine_m(lat, lon, float(match["latitude"]),
                                       float(match["longitude"]))
                if abs(expected - stated_lm) > DISTANCE_TOLERANCE_M:
                    err(f"[distances] {hid}: distance_to_landmark_m="
                        f"{stated_lm:.0f} but coordinates give {expected:.0f}")
                closest = min(
                    (haversine_m(lat, lon, float(lm["latitude"]),
                                 float(lm["longitude"]))
                     for lm in landmarks_by_city.get(city_key, [])),
                    default=None)
                if closest is not None and expected - closest > DISTANCE_TOLERANCE_M:
                    err(f"[distances] {hid}: nearest_landmark is {named!r} at "
                        f"{expected:.0f}m but a closer one exists at "
                        f"{closest:.0f}m")

    # ----- pricing --------------------------------------------------------- #
    tier_bounds = []
    for t in tiers:
        lo = as_float(t["min_uzs"]) or 0.0
        hi_raw = (t.get("max_uzs") or "").strip()
        tier_bounds.append((t["tier"], lo,
                            as_float(hi_raw) if hi_raw else float("inf")))

    rate_by_hotel = {}
    for r in rates:
        rid, hid = r["rate_id"], r["hotel_id"]
        if hid not in ids:
            err(f"[pricing] rate {rid} references unknown hotel_id {hid}")
            continue
        rate_by_hotel[hid] = r
        mid = as_float(r["nightly_price_uzs"])
        lo = as_float(r.get("nightly_price_uzs_min", ""))
        hi = as_float(r.get("nightly_price_uzs_max", ""))
        total = as_float(r["total_stay_price_uzs"])
        nights = as_int(r.get("nights", "")) or 0
        if mid is None or mid <= 0:
            err(f"[pricing] {rid}: nightly_price_uzs is not positive")
            continue
        if lo is not None and hi is not None and not (lo <= mid <= hi):
            err(f"[pricing] {rid}: min/mid/max out of order ({lo}/{mid}/{hi})")
        if total is not None and nights and abs(total - mid * nights) > 1:
            err(f"[pricing] {rid}: total {total} != {mid} x {nights}")
        if r["sample_check_in"] >= r["sample_check_out"]:
            err(f"[pricing] {rid}: check-in is not before check-out")
        expected = next((n for n, a, b in tier_bounds if a <= mid < b), None)
        if expected and r["price_tier"] != expected:
            err(f"[pricing] {rid}: price_tier {r['price_tier']!r} but "
                f"{mid:,.0f} UZS falls in {expected!r}")

    for h in hotels:
        hid = h["hotel_id"]
        rate = rate_by_hotel.get(hid)
        if rate is None:
            warn(f"[pricing] {hid} has no row in hotel_rates.csv")
            continue
        if (h.get("price_tier") or "") != rate["price_tier"]:
            err(f"[pricing] {hid}: hotels.csv price_tier "
                f"{h.get('price_tier')!r} != hotel_rates.csv "
                f"{rate['price_tier']!r}")
        if str(h.get("nightly_price_uzs") or "") != str(rate["nightly_price_uzs"]):
            err(f"[pricing] {hid}: hotels.csv nightly_price_uzs mirrors "
                f"hotel_rates.csv incorrectly")

    # ----- reviews --------------------------------------------------------- #
    by_hotel: dict[str, list[tuple[str, float, int | None]]] = {}
    for o in observations:
        oid, hid = o["observation_id"], o["hotel_id"]
        if hid not in ids:
            err(f"[reviews] {oid} references unknown hotel_id {hid}")
            continue
        score = as_float(o.get("review_score"))
        if score is None or not 0.0 <= score <= 10.0:
            err(f"[reviews] {oid}: review_score {o.get('review_score')!r} is "
                f"not a number in 0-10 (normalise before storing)")
            continue
        if (o.get("score_scale") or "").strip() != "0-10":
            err(f"[reviews] {oid}: score_scale must be '0-10' after "
                f"normalisation, got {o.get('score_scale')!r}")
        count = as_int(o.get("review_count"))
        if (o.get("review_count") or "").strip() and (count is None or count < 0):
            err(f"[reviews] {oid}: review_count {o.get('review_count')!r} "
                f"is not a non-negative integer")
        if not (o.get("source") or "").strip():
            err(f"[reviews] {oid}: source is empty")
        # The dataset must not accumulate copyrighted review prose.
        for column in ("review_text", "text", "snippet", "comment", "body"):
            if (o.get(column) or "").strip():
                err(f"[reviews] {oid}: column {column!r} contains review text. "
                    f"Review prose is the author's copyright - store scores "
                    f"and fetch text at display time.")
        by_hotel.setdefault(hid, []).append((o["source"], score, count))

    for h in hotels:
        hid = h["hotel_id"]
        expected = aggregate(by_hotel.get(hid, []))
        for column, value in expected.items():
            actual = (h.get(column) or "").strip()
            if str(value) != actual:
                err(f"[reviews] {hid}: {column} is {actual!r} but "
                    f"recomputing from hotel_reviews.csv gives {value!r} "
                    f"- the tables have drifted; run "
                    f"04_fetch_reviews.py --recompute")
                break
        count = as_int(h.get("review_count")) or 0
        stated = (h.get("review_confidence") or "").strip()
        if stated and stated != confidence_for(count):
            err(f"[reviews] {hid}: review_confidence {stated!r} does not match "
                f"{count} reviews (expected {confidence_for(count)!r})")
        score = as_float(h.get("review_score"))
        lo, hi = as_float(h.get("review_score_min")), as_float(h.get("review_score_max"))
        if score is not None and lo is not None and hi is not None:
            if not (lo - 1e-9 <= score <= hi + 1e-9):
                err(f"[reviews] {hid}: consensus {score} outside its own "
                    f"source range {lo}-{hi}")

    # ----- report ---------------------------------------------------------- #
    def tally(column: str) -> dict[str, int]:
        out: dict[str, int] = {}
        for h in hotels:
            key = (h.get(column) or "unset").strip() or "unset"
            out[key] = out.get(key, 0) + 1
        return out

    areas = tally("tourism_area")
    print("=" * 64)
    print("Uzbekistan hotels dataset v2 - validation report")
    print("=" * 64)
    print(f"  properties           {len(hotels)}")
    for area, count in sorted(areas.items(), key=lambda kv: -kv[1]):
        print(f"      {area:18s} {count}")
    print(f"  rate rows            {len(rates)}")
    print(f"  review observations  {len(observations)} "
          f"across {len({o['source'] for o in observations})} sources")
    print(f"  coordinates present  {resolved}/{len(hotels)} "
          f"({resolved / max(len(hotels), 1) * 100:.0f}%)")
    scored = sum(1 for h in hotels if (h.get("review_score") or "").strip())
    print(f"  review score present {scored}/{len(hotels)} "
          f"({scored / max(len(hotels), 1) * 100:.0f}%)")
    print("  geocode_status:")
    for key, value in sorted(tally("geocode_status").items(), key=lambda kv: -kv[1]):
        print(f"      {key:18s} {value}")
    print("  review_confidence:")
    for key, value in sorted(tally("review_confidence").items(), key=lambda kv: -kv[1]):
        print(f"      {key:18s} {value}")

    print("-" * 64)
    if warnings:
        print(f"WARNINGS ({len(warnings)}):")
        for w in warnings[:30]:
            print(f"  ! {w}")
        if len(warnings) > 30:
            print(f"  ... and {len(warnings) - 30} more")
    if errors:
        print(f"ERRORS ({len(errors)}):")
        for e in errors[:30]:
            print(f"  x {e}")
        if len(errors) > 30:
            print(f"  ... and {len(errors) - 30} more")
        print("\nFAILED")
        return 1
    if warnings and args.strict:
        print("\nFAILED (--strict)")
        return 1
    print("\nPASSED" + (f" with {len(warnings)} warning(s)" if warnings else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
