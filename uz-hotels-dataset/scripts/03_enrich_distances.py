#!/usr/bin/env python3
"""
03_enrich_distances.py - compute walking-relevant distances from each hotel's
resolved coordinates. Runs entirely offline; no network needed.

    python 03_enrich_distances.py
    python 03_enrich_distances.py --city khiva
    python 03_enrich_distances.py --verify-landmarks   # needs network

Fills on data/hotels.csv:
    distance_to_centre_m     straight-line metres to the city centroid
    nearest_landmark         closest entry in data/landmarks.csv for that city
    distance_to_landmark_m   straight-line metres to it

Why this matters for a tourist app: in Khiva and Bukhara "inside the old town"
versus "2 km out" is the single biggest practical difference between two
otherwise identical 3-star hotels, and it is the thing a star rating and a
review score both fail to capture. Sorting or filtering on
distance_to_landmark_m gives users that directly.

These are straight-line (haversine) distances, not walking routes. In Khiva's
Ichan Qala the two are close; in Tashkent they are not. The column name says
_m and the README says straight-line - do not relabel it "walk time" in the UI
without routing it properly.

--verify-landmarks re-resolves every anchor in data/landmarks.csv against
Nominatim and reports any that sit more than 400 m from the stored value, so a
wrong anchor cannot quietly skew every distance in a city.
"""
from __future__ import annotations

import argparse
import csv
import math
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _seed import CITIES  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "uz-hotels-dataset/2.0 (local research build; contact: you@example.com)"
LANDMARK_DRIFT_WARN_M = 400


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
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


def load(name: str):
    path = DATA / name
    if not path.exists():
        sys.exit(f"data/{name} not found - run 00_build_seed.py first")
    with path.open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        return list(reader), list(reader.fieldnames or [])


def verify_landmarks(landmarks: list[dict], pause: float) -> int:
    try:
        import requests
    except ImportError:
        sys.exit("pip install requests")
    print("Re-resolving landmark anchors against Nominatim...\n")
    drifted = 0
    for lm in landmarks:
        query = f"{lm['landmark_name']}, {lm['city']}, Uzbekistan"
        try:
            resp = requests.get(
                NOMINATIM_URL,
                params={"q": query, "format": "jsonv2", "limit": 1,
                        "countrycodes": "uz"},
                headers={"User-Agent": USER_AGENT}, timeout=45)
            resp.raise_for_status()
            results = resp.json()
        except Exception as exc:  # noqa: BLE001
            print(f"  {lm['landmark_name']:32} lookup failed: {exc}")
            time.sleep(pause)
            continue
        time.sleep(pause)
        if not results:
            print(f"  {lm['landmark_name']:32} not found")
            continue
        lat, lon = float(results[0]["lat"]), float(results[0]["lon"])
        delta = haversine_m(float(lm["latitude"]), float(lm["longitude"]), lat, lon)
        flag = "  DRIFT" if delta > LANDMARK_DRIFT_WARN_M else ""
        if delta > LANDMARK_DRIFT_WARN_M:
            drifted += 1
        print(f"  {lm['landmark_name']:32} {delta:7.0f} m from stored anchor"
              f"{flag}")
        if flag:
            print(f"      stored  {lm['latitude']}, {lm['longitude']}")
            print(f"      found   {lat:.6f}, {lon:.6f}")
    print(f"\n{drifted} anchor(s) beyond {LANDMARK_DRIFT_WARN_M} m. "
          f"Edit LANDMARKS in scripts/_seed.py if any look wrong, then re-run "
          f"00_build_seed.py and this script.")
    return drifted


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--city", action="append", dest="cities")
    ap.add_argument("--verify-landmarks", action="store_true")
    ap.add_argument("--pause", type=float, default=1.1)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    landmarks, _ = load("landmarks.csv")
    if args.verify_landmarks:
        return 0 if verify_landmarks(landmarks, args.pause) == 0 else 0

    hotels, columns = load("hotels.csv")
    for extra in ("distance_to_centre_m", "nearest_landmark",
                  "distance_to_landmark_m"):
        if extra not in columns:
            columns.append(extra)

    by_city: dict[str, list[dict]] = {}
    for lm in landmarks:
        by_city.setdefault(lm["city_key"], []).append(lm)
    display_to_key = {v[0]: k for k, v in CITIES.items()}

    done = skipped = 0
    for row in hotels:
        lat, lon = as_float(row.get("latitude")), as_float(row.get("longitude"))
        city_key = display_to_key.get(row["city"], "")
        if lat is None or lon is None or not city_key:
            skipped += 1
            continue
        if args.cities and city_key not in args.cities:
            continue

        clat, clon = CITIES[city_key][4], CITIES[city_key][5]
        row["distance_to_centre_m"] = int(round(haversine_m(lat, lon, clat, clon)))

        best_name, best_distance = "", None
        for lm in by_city.get(city_key, []):
            distance = haversine_m(lat, lon, float(lm["latitude"]),
                                   float(lm["longitude"]))
            if best_distance is None or distance < best_distance:
                best_name, best_distance = lm["landmark_name"], distance
        if best_distance is not None:
            row["nearest_landmark"] = best_name
            row["distance_to_landmark_m"] = int(round(best_distance))
        done += 1

    print(f"computed distances for {done} properties; "
          f"{skipped} skipped (no coordinates yet)")
    if skipped and not done:
        print("Run 01_fetch_osm.py / 02_geocode_gaps.py first.")

    if args.dry_run:
        print("--dry-run: nothing written.")
        return 0

    with (DATA / "hotels.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(hotels)
    if done:
        print("wrote data/hotels.csv")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
