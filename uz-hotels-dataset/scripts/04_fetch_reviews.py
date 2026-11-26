#!/usr/bin/env python3
"""
04_fetch_reviews.py - add review observations from a source you are entitled
to use, then recompute the consensus on data/hotels.csv.

WHAT THIS WILL AND WILL NOT DO
------------------------------
It adds review SCORES and COUNTS, which are facts.

It does not store review TEXT by default, and it never invents any. Review
prose belongs to the person who wrote it and is licensed to the platform
hosting it; Google's Places policy also restricts caching Places content
(place_id is the stated exception) and requires author attribution next to
anything you display. So the default for every live provider is
reference mode: store the provider's stable id, the score and the count, and
fetch the text at display time through the provider's own API.

    --with-text   opt in to storing snippets where the provider's terms allow
                  it (TripAdvisor, your own affiliate feed, your own users).
                  Never available for Google.

PROVIDERS
---------
  tripadvisor   TripAdvisor Content API. Free tier. Returns rating,
                num_reviews, a web_url and up to a few snippets. Requires the
                TripAdvisor logo plus a link back wherever you display it.
                Set TRIPADVISOR_API_KEY.
  google        Google Places API (New). Stores place_id + rating +
                userRatingCount as a reference; text is fetched at display
                time. Set GOOGLE_MAPS_API_KEY.
  affiliate     Your affiliate content feed (Booking/Agoda/Expedia/
                Hostelworld). Review scores usually ship with the property
                feed and are licensed to you under the affiliate agreement.
                --feed-file dump.csv|.json
  manifest      Your own data: hotel_id,source,review_score,review_count
                [,score_scale,as_of]. Use this for your app's own user reviews.

USAGE
-----
    python 04_fetch_reviews.py --provider tripadvisor --limit 50
    python 04_fetch_reviews.py --provider google --city khiva
    python 04_fetch_reviews.py --provider affiliate --feed-file dump.csv
    python 04_fetch_reviews.py --provider manifest --manifest own_reviews.csv
    python 04_fetch_reviews.py --recompute        # re-aggregate, no fetching

Existing observations for the same (hotel, source) are REPLACED, not
duplicated, so re-running refreshes rather than inflating the sample.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import os
import sys
import time
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _match import assign_feed_to_hotels, normalize_name, register_city_tokens  # noqa: E402
from _reviews import aggregate, normalise_score  # noqa: E402
from _seed import CITIES  # noqa: E402

for _display, _uz, *_rest in CITIES.values():
    register_city_tokens(_display, _uz)

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CACHE = DATA / "_cache" / "reviews"

USER_AGENT = "uz-hotels-dataset/2.0 (local research build; contact: you@example.com)"
TA_SEARCH = "https://api.content.tripadvisor.com/api/v1/location/search"
TA_DETAILS = "https://api.content.tripadvisor.com/api/v1/location/{id}/details"
PLACES_SEARCH = "https://places.googleapis.com/v1/places:searchText"

REVIEW_COLUMNS = [
    "observation_id", "hotel_id", "hotel_name", "source",
    "review_score", "score_scale", "review_count", "as_of",
    "collected_via", "includes_text", "note",
    "provider_place_id", "provider_url", "snippet_count",
]

FEED_NAME_COLS = ["hotel_name", "name", "property_name", "hotelname", "title"]
FEED_CITY_COLS = ["city", "city_name", "destination", "location", "town"]
FEED_SCORE_COLS = ["review_score", "rating", "guest_rating", "score",
                   "review_rating", "reviewscore"]
FEED_COUNT_COLS = ["review_count", "num_reviews", "reviews", "rating_count",
                   "number_of_reviews", "reviewcount"]


# --------------------------------------------------------------------------- #
def cached(key: str, fetch, *, refresh: bool = False):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / f"{hashlib.sha256(key.encode()).hexdigest()[:20]}.json"
    if path.exists() and not refresh:
        return json.loads(path.read_text(encoding="utf-8"))
    payload = fetch()
    path.write_text(json.dumps(payload), encoding="utf-8")
    return payload


def pick_column(available: list[str], candidates: list[str]) -> str:
    lowered = {c.lower().strip(): c for c in available}
    for candidate in candidates:
        if candidate in lowered:
            return lowered[candidate]
    for key, original in lowered.items():
        if any(candidate in key for candidate in candidates):
            return original
    return ""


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
def tripadvisor_lookup(name: str, city: str, api_key: str, *,
                       with_text: bool, refresh: bool) -> dict | None:
    import requests

    def search():
        resp = requests.get(TA_SEARCH, params={
            "key": api_key, "searchQuery": name, "address": f"{city}, Uzbekistan",
            "category": "hotels", "language": "en",
        }, headers={"User-Agent": USER_AGENT, "accept": "application/json"},
            timeout=45)
        resp.raise_for_status()
        return resp.json()

    try:
        found = cached(f"ta:search:{name}:{city}", search, refresh=refresh)
    except Exception as exc:  # noqa: BLE001
        print(f"    tripadvisor search failed: {exc}")
        return None
    items = found.get("data") or []
    if not items:
        return None
    location_id = items[0].get("location_id")
    if not location_id:
        return None

    def details():
        resp = requests.get(TA_DETAILS.format(id=location_id),
                            params={"key": api_key, "language": "en",
                                    "currency": "USD"},
                            headers={"User-Agent": USER_AGENT,
                                     "accept": "application/json"}, timeout=45)
        resp.raise_for_status()
        return resp.json()

    try:
        detail = cached(f"ta:details:{location_id}", details, refresh=refresh)
    except Exception as exc:  # noqa: BLE001
        print(f"    tripadvisor details failed: {exc}")
        return None

    rating = as_float(detail.get("rating"))
    if rating is None:
        return None
    return {
        "source": "tripadvisor",
        "score": normalise_score(rating, 5.0),
        "count": as_int(detail.get("num_reviews")),
        "place_id": str(location_id),
        "url": detail.get("web_url", ""),
        "snippets": 0,  # Content API returns snippets separately; see --with-text
        "note": "TripAdvisor Content API. Displaying this requires the "
                "TripAdvisor logo and a link back to web_url."
                + ("" if with_text else " Scores only; text not stored."),
    }


def google_lookup(name: str, city: str, api_key: str, *, refresh: bool) -> dict | None:
    import requests

    def search():
        resp = requests.post(PLACES_SEARCH, json={
            "textQuery": f"{name}, {city}, Uzbekistan", "maxResultCount": 1,
        }, headers={
            "Content-Type": "application/json", "X-Goog-Api-Key": api_key,
            "X-Goog-FieldMask": "places.id,places.displayName,places.rating,"
                                "places.userRatingCount,places.googleMapsUri",
        }, timeout=45)
        resp.raise_for_status()
        return resp.json()

    try:
        payload = cached(f"g:{name}:{city}", search, refresh=refresh)
    except Exception as exc:  # noqa: BLE001
        print(f"    places search failed: {exc}")
        return None
    places = payload.get("places") or []
    if not places:
        return None
    place = places[0]
    rating = as_float(place.get("rating"))
    if rating is None:
        return None
    return {
        "source": "google",
        "score": normalise_score(rating, 5.0),
        "count": as_int(place.get("userRatingCount")),
        "place_id": place.get("id", ""),
        "url": place.get("googleMapsUri", ""),
        "snippets": 0,
        "note": "Google Places reference. place_id is the only field Google "
                "permits storing indefinitely - re-fetch rating and reviews at "
                "display time, with author attribution.",
    }


def load_feed(path: Path, *, name_col: str, city_col: str,
              score_col: str, count_col: str) -> list[dict]:
    suffix = path.suffix.lower()
    if suffix in {".csv", ".tsv"}:
        with path.open(newline="", encoding="utf-8-sig") as fh:
            records = [dict(r) for r in csv.DictReader(
                fh, delimiter="\t" if suffix == ".tsv" else ",")]
    elif suffix == ".json":
        payload = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(payload, dict):
            for key in ("hotels", "data", "results", "properties", "items"):
                if isinstance(payload.get(key), list):
                    payload = payload[key]
                    break
            else:
                payload = [payload]
        records = [r for r in payload if isinstance(r, dict)]
    else:
        sys.exit(f"unsupported feed format: {suffix}")
    if not records:
        sys.exit(f"no records parsed from {path}")

    columns = list(records[0].keys())
    name_c = name_col or pick_column(columns, FEED_NAME_COLS)
    city_c = city_col or pick_column(columns, FEED_CITY_COLS)
    score_c = score_col or pick_column(columns, FEED_SCORE_COLS)
    count_c = count_col or pick_column(columns, FEED_COUNT_COLS)
    if not name_c or not score_c:
        sys.exit(f"could not find name/score columns in {columns}; "
                 f"pass --name-col / --score-col")
    print(f"  feed columns -> name={name_c!r} city={city_c!r} "
          f"score={score_c!r} count={count_c!r}")

    out = []
    for record in records:
        score = as_float(record.get(score_c))
        name = str(record.get(name_c, "")).strip()
        if name and score is not None:
            out.append({"name": name,
                        "city": str(record.get(city_c, "")).strip(),
                        "score": score,
                        "count": as_int(record.get(count_c)) if count_c else None})
    print(f"  {len(out)} feed rows carry a name and a score")
    return out


# --------------------------------------------------------------------------- #
def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--provider", choices=["tripadvisor", "google", "affiliate",
                                           "manifest"])
    ap.add_argument("--recompute", action="store_true",
                    help="re-aggregate hotels.csv from hotel_reviews.csv only")
    ap.add_argument("--feed-file", type=Path)
    ap.add_argument("--manifest", type=Path)
    ap.add_argument("--name-col", default="")
    ap.add_argument("--city-col", default="")
    ap.add_argument("--score-col", default="")
    ap.add_argument("--count-col", default="")
    ap.add_argument("--feed-scale", type=float, default=10.0,
                    help="max of the feed's rating scale (10 or 5)")
    ap.add_argument("--city", action="append", dest="cities")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--pause", type=float, default=1.0)
    ap.add_argument("--with-text", action="store_true",
                    help="store snippets where the provider's terms allow")
    ap.add_argument("--refresh", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    if not args.provider and not args.recompute:
        sys.exit("pass --provider <name> or --recompute")
    if args.with_text and args.provider == "google":
        sys.exit("--with-text is not available for Google: its terms do not "
                 "permit storing review content. Use reference mode and fetch "
                 "at display time.")

    with (DATA / "hotels.csv").open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        hotels, hotel_columns = list(reader), list(reader.fieldnames or [])
    with (DATA / "hotel_reviews.csv").open(newline="", encoding="utf-8") as fh:
        reader = csv.DictReader(fh)
        observations = list(reader)
    columns = list(REVIEW_COLUMNS)
    for existing in (reader.fieldnames or []):
        if existing not in columns:
            columns.append(existing)

    display_to_key = {v[0]: k for k, v in CITIES.items()}
    today = date.today().isoformat()
    added = replaced = missed = 0

    if args.provider:
        api_key = ""
        if args.provider == "tripadvisor":
            api_key = os.environ.get("TRIPADVISOR_API_KEY", "")
            if not api_key:
                sys.exit("set TRIPADVISOR_API_KEY")
        if args.provider == "google":
            api_key = os.environ.get("GOOGLE_MAPS_API_KEY", "")
            if not api_key:
                sys.exit("set GOOGLE_MAPS_API_KEY")
        if args.provider == "affiliate" and not args.feed_file:
            sys.exit("--provider affiliate needs --feed-file")
        if args.provider == "manifest" and not args.manifest:
            sys.exit("--provider manifest needs --manifest")

        targets = [h for h in hotels
                   if not args.cities
                   or display_to_key.get(h["city"]) in args.cities]
        if args.limit:
            targets = targets[:args.limit]

        results: dict[str, dict] = {}

        if args.provider == "manifest":
            with args.manifest.open(newline="", encoding="utf-8") as fh:
                for record in csv.DictReader(fh):
                    score = as_float(record.get("review_score"))
                    if score is None:
                        continue
                    scale = as_float(record.get("score_scale")) or 10.0
                    results[record["hotel_id"].strip()] = {
                        "source": record.get("source", "own"),
                        "score": normalise_score(score, scale),
                        "count": as_int(record.get("review_count")),
                        "place_id": "", "url": record.get("url", ""),
                        "snippets": 0,
                        "note": "Supplied by the dataset owner.",
                    }
        elif args.provider == "affiliate":
            feed = load_feed(args.feed_file, name_col=args.name_col,
                             city_col=args.city_col, score_col=args.score_col,
                             count_col=args.count_col)
            # Same one-to-one guard the image pipeline uses: two different
            # properties must never be handed the same feed row's rating.
            assignment, contested = assign_feed_to_hotels(targets, feed)
            print(f"  matched {len(assignment)}/{len(targets)} properties "
                  f"({contested} weaker claim(s) rejected)\n")
            for hotel_id, index in assignment.items():
                entry = feed[index]
                results[hotel_id] = {
                    "source": "affiliate_feed",
                    "score": normalise_score(entry["score"], args.feed_scale),
                    "count": entry["count"], "place_id": "", "url": "",
                    "snippets": 0,
                    "note": "Affiliate content feed; licensed under your "
                            "affiliate agreement.",
                }
        else:
            for n, hotel in enumerate(targets, 1):
                name, city = hotel["hotel_name"], hotel["city"]
                print(f"[{n}/{len(targets)}] {name} ({city})")
                if args.provider == "tripadvisor":
                    found = tripadvisor_lookup(name, city, api_key,
                                               with_text=args.with_text,
                                               refresh=args.refresh)
                else:
                    found = google_lookup(name, city, api_key,
                                          refresh=args.refresh)
                time.sleep(args.pause)
                if not found:
                    missed += 1
                    print("    no match")
                    continue
                results[hotel["hotel_id"]] = found
                print(f"    {found['source']}: {found['score']}/10 "
                      f"from {found['count'] or 'unknown'} reviews")

        # Replace any prior observation from the same (hotel, source).
        for hotel_id, found in results.items():
            hotel = next((h for h in hotels if h["hotel_id"] == hotel_id), None)
            if hotel is None:
                continue
            before = len(observations)
            observations = [o for o in observations
                            if not (o["hotel_id"] == hotel_id
                                    and o["source"] == found["source"])]
            if len(observations) < before:
                replaced += 1
            else:
                added += 1
            seq = sum(1 for o in observations if o["hotel_id"] == hotel_id) + 1
            observations.append({
                "observation_id": f"{hotel_id}-rv{seq:02d}",
                "hotel_id": hotel_id, "hotel_name": hotel["hotel_name"],
                "source": found["source"], "review_score": found["score"],
                "score_scale": "0-10",
                "review_count": found["count"] if found["count"] is not None else "",
                "as_of": today,
                "collected_via": f"{args.provider}_api"
                                 if args.provider in ("tripadvisor", "google")
                                 else args.provider,
                "includes_text": 1 if (args.with_text and found["snippets"]) else 0,
                "note": found["note"],
                "provider_place_id": found["place_id"],
                "provider_url": found["url"],
                "snippet_count": found["snippets"],
            })

    # ----- recompute the consensus on every hotel -------------------------- #
    by_hotel: dict[str, list[tuple[str, float, int | None]]] = {}
    for o in observations:
        score = as_float(o.get("review_score"))
        if score is None:
            continue
        by_hotel.setdefault(o["hotel_id"], []).append(
            (o["source"], score, as_int(o.get("review_count"))))

    changed = 0
    for hotel in hotels:
        summary = aggregate(by_hotel.get(hotel["hotel_id"], []))
        if any(str(hotel.get(k, "")) != str(v) for k, v in summary.items()):
            changed += 1
        hotel.update(summary)

    print(f"\n--- summary ---\n  new observations    {added}\n"
          f"  refreshed           {replaced}\n  no match            {missed}\n"
          f"  hotel rows changed  {changed}")

    if args.dry_run:
        print("\n--dry-run: nothing written.")
        return 0

    with (DATA / "hotel_reviews.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(observations)
    with (DATA / "hotels.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=hotel_columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(hotels)
    print(f"\nwrote data/hotel_reviews.csv ({len(observations)} observations) "
          f"and data/hotels.csv")
    print("Attribution is not optional: TripAdvisor requires its logo and a "
          "link back, Google requires author attribution next to any review "
          "you display. The provider_url column is there for that.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
