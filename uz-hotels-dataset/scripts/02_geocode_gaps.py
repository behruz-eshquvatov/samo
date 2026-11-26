#!/usr/bin/env python3
"""
02_geocode_gaps.py - fill coordinates for properties that Overpass could not
match, using the Nominatim search API.

    python 02_geocode_gaps.py                 # geocode pending + osm_no_match
    python 02_geocode_gaps.py --city khiva
    python 02_geocode_gaps.py --dry-run
    python 02_geocode_gaps.py --limit 25      # stop after N lookups

NOMINATIM USAGE POLICY - please read
------------------------------------
The public Nominatim instance allows at most 1 request per second, requires a
genuine identifying User-Agent, and forbids bulk geocoding. This script:
  * sleeps >= 1.1s between requests (--pause to raise it),
  * only looks up rows that still lack coordinates,
  * caches every response under data/_cache/nominatim/ so re-runs cost nothing.
Set a real contact address in USER_AGENT below before running at any scale, and
for large volumes use your own Nominatim instance or a paid geocoder.

QUALITY GUARDS
--------------
A result is rejected unless it is inside the Uzbekistan bounding box AND within
MAX_KM of the expected city centre. Rejected rows are marked
geocode_status=geocode_rejected with the reason in geocode_note, so nothing
silently lands in the wrong place. Nominatim hits are recorded with
geo_precision=nominatim_<osm_type> and are inherently less precise than an OSM
building match - treat them as "good enough to show on a map", not survey grade.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import sys
import time
from datetime import date
from pathlib import Path

try:
    import requests
except ImportError:
    sys.exit("pip install requests")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _seed import CITIES  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CACHE = DATA / "_cache" / "nominatim"

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "uz-hotels-dataset/1.0 (local research build; contact: you@example.com)"

UZ_BBOX = (37.1, 55.9, 45.7, 73.2)   # (lat_min, lon_min, lat_max, lon_max)
MAX_KM = {"tashkent": 35.0, "samarkand": 25.0, "bukhara": 25.0,
          "chimgan": 45.0, "nurata": 60.0}
DEFAULT_MAX_KM = 20.0

RETRY_STATUSES = {429, 502, 503, 504}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def cache_path(query: str) -> Path:
    digest = hashlib.sha256(query.encode("utf-8")).hexdigest()[:20]
    return CACHE / f"{digest}.json"


def nominatim_search(query: str, *, pause: float, refresh: bool) -> list[dict]:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = cache_path(query)
    if path.exists() and not refresh:
        return json.loads(path.read_text(encoding="utf-8"))

    params = {"q": query, "format": "jsonv2", "limit": 5,
              "countrycodes": "uz", "addressdetails": 1}
    for attempt in range(3):
        try:
            resp = requests.get(NOMINATIM_URL, params=params,
                                headers={"User-Agent": USER_AGENT}, timeout=45)
            if resp.status_code in RETRY_STATUSES:
                wait = pause * (attempt + 2)
                print(f"    HTTP {resp.status_code}; backing off {wait:.1f}s")
                time.sleep(wait)
                continue
            resp.raise_for_status()
            payload = resp.json()
            path.write_text(json.dumps(payload), encoding="utf-8")
            time.sleep(pause)
            return payload
        except Exception as exc:  # noqa: BLE001
            print(f"    attempt {attempt + 1} failed: {exc}")
            time.sleep(pause * (attempt + 2))
    return []


def pick_result(results: list[dict], city_key: str) -> tuple[dict | None, str]:
    """Return (result, reason_if_rejected)."""
    if not results:
        return None, "no_results"
    _d, _uz, _r, _rc, clat, clon, _m, _q = CITIES[city_key]
    limit = MAX_KM.get(city_key, DEFAULT_MAX_KM)
    rejected = []
    for res in results:
        try:
            lat, lon = float(res["lat"]), float(res["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        if not (UZ_BBOX[0] <= lat <= UZ_BBOX[2] and UZ_BBOX[1] <= lon <= UZ_BBOX[3]):
            rejected.append("outside_uzbekistan")
            continue
        dist = haversine_km(clat, clon, lat, lon)
        if dist > limit:
            rejected.append(f"{dist:.1f}km_from_{city_key}")
            continue
        res["_distance_km"] = round(dist, 2)
        return res, ""
    return None, rejected[0] if rejected else "no_usable_result"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--city", action="append", dest="cities")
    ap.add_argument("--limit", type=int, default=0, help="max lookups this run")
    ap.add_argument("--pause", type=float, default=1.1,
                    help="seconds between requests (policy minimum 1.0)")
    ap.add_argument("--refresh", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if args.pause < 1.0:
        sys.exit("--pause must be >= 1.0 to respect the Nominatim usage policy")

    path = DATA / "hotels.csv"
    if not path.exists():
        sys.exit("data/hotels.csv not found - run 00_build_seed.py first")
    with path.open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        rows, columns = list(reader), list(reader.fieldnames or [])
    for extra in ("geocode_note", "nominatim_display_name"):
        if extra not in columns:
            columns.append(extra)

    display_to_key = {v[0]: k for k, v in CITIES.items()}
    today = date.today().isoformat()
    todo = [r for r in rows
            if not (r.get("latitude") or "").strip()
            and (not args.cities or display_to_key.get(r["city"]) in args.cities)]

    if not todo:
        print("Nothing to geocode - every row already has coordinates.")
        return 0

    print(f"{len(todo)} rows need coordinates "
          f"(~{len(todo) * args.pause / 60:.1f} min at {args.pause}s/request)\n")

    resolved = rejected = 0
    for n, row in enumerate(todo, 1):
        if args.limit and n > args.limit:
            print(f"\n--limit {args.limit} reached; stopping.")
            break
        city_key = display_to_key.get(row["city"], "")
        if not city_key:
            continue
        name, city = row["hotel_name"], row["city"]
        queries = [f"{name}, {city}, Uzbekistan", f"{name}, Uzbekistan"]
        if (row.get("address") or "").strip():
            queries.insert(0, f"{row['address']}, Uzbekistan")

        print(f"[{n}/{len(todo)}] {name} ({city})")
        chosen, reason = None, "no_results"
        for query in queries:
            results = nominatim_search(query, pause=args.pause, refresh=args.refresh)
            chosen, reason = pick_result(results, city_key)
            if chosen:
                break

        if not chosen:
            row["geocode_status"] = "geocode_rejected"
            row["geocode_note"] = reason
            rejected += 1
            print(f"    rejected ({reason})")
            continue

        row["latitude"] = f"{float(chosen['lat']):.6f}"
        row["longitude"] = f"{float(chosen['lon']):.6f}"
        row["geo_source"] = "nominatim"
        row["geo_precision"] = f"nominatim_{chosen.get('osm_type', 'unknown')}"
        row["geocode_status"] = "resolved_approx"
        row["geocode_note"] = f"{chosen.get('_distance_km')}km from city centre"
        row["nominatim_display_name"] = chosen.get("display_name", "")
        row["osm_type"] = chosen.get("osm_type", "") or row.get("osm_type", "")
        row["osm_id"] = str(chosen.get("osm_id", "") or row.get("osm_id", ""))
        row["last_verified"] = today
        if not (row.get("address") or "").strip():
            addr = chosen.get("address") or {}
            parts = [addr.get("road", ""), addr.get("house_number", ""),
                     addr.get("city") or addr.get("town") or addr.get("village", "")]
            joined = ", ".join(p for p in parts if p)
            if joined:
                row["address"] = joined
                row["address_source"] = "nominatim"
        resolved += 1
        print(f"    OK {row['latitude']}, {row['longitude']} "
              f"({row['geo_precision']}, {chosen.get('_distance_km')}km)")

    print(f"\n--- summary ---\n  resolved_approx {resolved}\n  rejected        {rejected}")

    if args.dry_run:
        print("\n--dry-run: nothing written.")
        return 0

    with path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    print(f"\nwrote data/hotels.csv")
    if rejected:
        print(f"{rejected} rows still unresolved - inspect geocode_note, then "
              f"either fix hotel_name/address and re-run, or drop the row.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
