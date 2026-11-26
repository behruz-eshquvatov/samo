# Uzbekistan Hotels Dataset — v2

Hotels, hostels and guesthouses across Uzbekistan's four main tourist
destinations, with coordinates, reference prices in UZS and review scores.
Built for a mobile app. CSV tables, no images.

**200 properties · 4 destinations · 83 review observations · 7 CSV tables**

| Destination | Properties | Covers |
|---|---:|---|
| Khorezm | 67 | Khiva + Urgench |
| Tashkent | 52 | |
| Bukhara | 45 | |
| Samarkand | 36 | |

---

## State of the data — read this first

| Field | Status | Source |
|---|---|---|
| name, city, region, type | **populated** | public OTA listing pages, Nov 2026 |
| hotel_class (stars) | **populated** + provenance | `hotel_class_source` |
| price bands (UZS) | **populated**, `is_estimate=1` | 2026 published market ranges |
| **review score + count** | **63 of 200 populated** | per-source, see below |
| **latitude / longitude** | **EMPTY — run step 1** | OpenStreetMap / Nominatim |
| address, amenities | partly populated | OTA listings, then OSM tags |
| distances | computed in step 3 | from coordinates |

Coordinates are blank rather than guessed. A hotel pinned 200 m wrong is worse
than one with no pin, so every coordinate comes from a named source and carries
`geo_source` and `geo_precision`. Step 1 fills them in a few minutes.

---

## Quick start

```bash
pip install -r scripts/requirements.txt

python scripts/00_build_seed.py                  # already run — rebuilds CSVs
python scripts/01_fetch_osm.py --add-unmatched   # coordinates + more properties
python scripts/02_geocode_gaps.py                # Nominatim fallback
python scripts/03_enrich_distances.py            # distances (offline)
python scripts/04_fetch_reviews.py --provider tripadvisor   # more review scores
python scripts/05_validate.py                    # must print PASSED

python scripts/test_match.py                     # regression tests, offline
python scripts/test_reviews.py
```

`--add-unmatched` is worth using: Overpass returns every accommodation feature
in each city, so it typically appends several hundred more genuine OSM
properties with real coordinates on top of the curated 200.

---

## Reviews

This is the part that needed the most care, so here is exactly what you have.

### What is in the dataset

**Scores and counts — facts, and they are real.** `data/hotel_reviews.csv`
holds one row per *(hotel, platform)* observation, each read off a public
listing page in Nov 2026 and normalised to a 0–10 scale.

### What is deliberately NOT in the dataset

**No review text, and none invented.** Review prose belongs to the traveller
who wrote it and is licensed to the platform hosting it. Fabricating review
text would also be the single worst failure mode for this product — tourists
pick a hotel on the strength of those words, and inventing them misleads a real
person into a real bad night. `05_validate.py` **fails the build** if a
`review_text` / `text` / `snippet` / `comment` column ever appears with content
in it.

Step 4 fetches genuine text live, from APIs that licence it.

### Platforms disagree, and the schema says so

The same hotel scores differently everywhere:

| Hotel | Expedia | Booking | Trip.com | Travelmyth |
|---|---|---|---|---|
| Mercure Bukhara Old Town | 9.4 (121) | 9.0 (1001) | — | 8.9 |
| Islambek Khiva | **6.0** (8) | **8.3** (139) | — | — |
| Hotel Malika Bukhara | 9.0 (114) | — | 8.1 | 9.0 |

So no single number is presented as "the" rating. Each hotel row carries:

```
review_score          count-weighted consensus across platforms
review_count          total sample behind it
review_sources        booking.com|expedia|travelmyth
review_source_count   3
review_score_min/max  8.9 / 9.4      <- show this spread in the UI
review_confidence     none | very_low | low | medium | high
```

Aggregation rules (`scripts/_reviews.py`, tested in `test_reviews.py`):

- **Weighted by sample size.** Islambek Khiva's 6.0-from-8-reviews does not get
  equal billing with 8.3-from-139; the consensus is 8.17, not the flat mean 7.15.
- **One vote per platform.** Two readings scraped from the same site collapse to
  the larger sample, so a platform cannot vote twice.
- **Confidence band from total sample.** This matters more than it looks:
  Pakhlavon Hotel shows **10.0 from one review**, Arkanchi shows **9.3 from
  301**. Sort naively and the one-review property tops your list.
  **Rank by `(review_confidence, review_score)`, not by score alone.**

Current spread: 10 high · 14 medium · 21 low · 13 very_low · 142 none.

### Step 4 — getting the rest, including text

```bash
python scripts/04_fetch_reviews.py --provider tripadvisor   # TRIPADVISOR_API_KEY
python scripts/04_fetch_reviews.py --provider google        # GOOGLE_MAPS_API_KEY
python scripts/04_fetch_reviews.py --provider affiliate --feed-file dump.csv
python scripts/04_fetch_reviews.py --provider manifest --manifest own.csv
python scripts/04_fetch_reviews.py --recompute              # re-aggregate only
```

- **tripadvisor** — Content API, free tier, gives rating + review count +
  `web_url`. Requires the TripAdvisor logo and a link back wherever displayed.
  `--with-text` stores snippets where their terms allow.
- **google** — stores `place_id` + rating + count as a *reference*; Google's
  policy is that Places content must not be cached beyond narrow exceptions
  (`place_id` is the exception), so fetch the text at display time with author
  attribution. `--with-text` is refused for Google on purpose.
- **affiliate** — review scores usually ship with the property feed and are
  licensed to you under the affiliate agreement. Uses the same one-to-one
  matching guard as everything else.
- **manifest** — your app's own user reviews.

Re-running replaces a prior observation from the same source rather than
duplicating it, so the sample never inflates.

---

## Distances — the field that actually drives bookings

`03_enrich_distances.py` computes, from the resolved coordinates:

```
distance_to_centre_m      straight-line metres to the city centroid
nearest_landmark          e.g. "Ichan Qala (Kalta Minor)", "Registan Square"
distance_to_landmark_m    straight-line metres to it
```

In Khiva and Bukhara, "inside the old town" versus "2 km out" is the biggest
practical difference between two otherwise identical 3-star hotels — and
neither the star rating nor the review score captures it. Anchors live in
`data/landmarks.csv`; `--verify-landmarks` re-resolves them against Nominatim
and flags any that have drifted more than 400 m.

These are **straight-line** distances, not walking routes. Don't relabel them
"walk time" in the UI without routing them properly.

---

## Tables

```
data/
├── hotels.csv           one row per property; review + price consensus folded in
├── hotel_rates.csv      reference nightly / total price in UZS
├── hotel_reviews.csv    one row per (hotel, platform) observation
├── cities.csv           city/region lookup, centroids, price multipliers
├── landmarks.csv        sight anchors for distance_to_landmark_m
├── price_tiers.csv      tier thresholds in UZS and USD
└── amenities_vocab.csv  controlled vocabulary for the amenities column
```

Join keys: `hotel_rates.hotel_id` and `hotel_reviews.hotel_id` → `hotels.hotel_id`.
`hotels.csv` mirrors `price_tier`, `nightly_price_uzs` and the review consensus
so the common list screen needs no join at all; `05_validate.py` checks the
mirror against the source tables and fails if they drift.

---

## Pricing

```
nightly_price_uzs = class_band_usd × city_multiplier × FX
```

Reference bands, not quotes — every row carries `is_estimate=1`, excludes taxes,
and assumes a 3-night April 2027 stay. FX is pinned at
**1 USD = 12,023.61 UZS (17 Nov 2026, Central Bank of Uzbekistan)**; the som has
been strengthening, so re-check it, edit `FX` in `scripts/_seed.py` and re-run
step 0 before using these commercially.

`booking_url` is a **search deeplink**, not a canonical property URL —
`booking_url_type=search` records that. Per-property URLs were not invented.

---

## Provenance columns

| column | values |
|---|---|
| `hotel_class_source` | `ota_listing`, `brand_standard`, `osm_stars`, `estimated` |
| `geo_source` / `geo_precision` | `osm`, `nominatim` / `node`, `way_centroid`, … |
| `geocode_status` | `pending`, `resolved`, `resolved_approx`, `osm_no_match`, `geocode_rejected` |
| `address_source` / `amenities_source` | `ota_listing`, `osm`, `nominatim`, `pending` |
| `review_status` / `review_confidence` | `pending`, `seeded` / `none`…`high` |
| `collected_via` (reviews) | `public_listing_page`, `tripadvisor_api`, `google`, `affiliate` |

Filter on these. `geocode_status=resolved` + `geo_precision=node` is the gold
standard; `resolved_approx` is fine to map but not to navigate to a door.

---

## Safety rails (fault-tested, not just written)

- **Coordinate sanity** — rejected unless inside Uzbekistan *and* within a sane
  radius of its city. The validator re-checks independently.
- **Name matching** — raw string similarity is dangerous: *Grand Mir Hotel*
  scores 0.84 against the unrelated *Garnet Mir Hotel*. `scripts/_match.py`
  gates on tokens first and prefers a miss over a wrong match.
- **One-to-one feed assignment** — two different properties can both clear the
  threshold on one feed row (*Hotel Jipek Joli* / *Jipek Joli Inn* did, in
  testing). Feed rows are assigned strictly one-to-one, strongest claim wins.
- **Review/consensus drift** — the validator recomputes every hotel's consensus
  from `hotel_reviews.csv` and fails if `hotels.csv` disagrees, so the two can
  never silently diverge.
- **Distance drift** — recomputed from coordinates and checked, including that
  `nearest_landmark` really is the nearest one.
- **No review text** — the validator fails the build if prose appears.
- **Non-destructive rebuilds** — step 0 preserves resolved coordinates,
  addresses, amenities and fetched review scores. `--force-reset` discards them.
- **Rate limits** — Overpass cached and paced; Nominatim capped at 1 req/sec.

Run `test_match.py` and `test_reviews.py` after touching `_match.py` or
`_reviews.py`. Both are offline.

---

## Extending

Add properties by editing `HOTELS` in `scripts/_seed.py`, then re-run step 0 —
never hand-type coordinates, let step 1 resolve them. Add review observations
to `REVIEW_OBSERVATIONS` with their source. Adding a fifth city later means
adding it to `CITIES`, `CITY_CODE` and `LANDMARKS`, and to `IN_SCOPE_AREAS` in
the validator.

Want SQLite or a denormalised JSON bundle? The tables are normalised and keyed,
so an export script is a short addition.

---

## Licensing

- **OpenStreetMap data** (coordinates, addresses, amenities, stars) —
  © OpenStreetMap contributors, **ODbL 1.0**. Attribute OSM and keep derived
  geodata under ODbL.
- **Review scores** — factual aggregates, each carrying its source. Displaying
  TripAdvisor or Google data carries their attribution requirements.
- **Price bands** — derived figures, not reproduced from any one source.
- Property names and addresses are factual data.

See `SOURCES.md`.
