# Sources & methodology — v2

Compiled 26 November 2026. Scope: Tashkent, Samarkand, Bukhara, Khorezm
(Khiva + Urgench).

## 1. Property names, cities, star classes

Collected from public hotel-listing index pages. Only factual listing fields
were used — property name, city, stated star rating, and the street address
where the page printed one. No descriptions, no review prose, no photographs.

- trip.com city and province indexes (Tashkent, Samarkand, Bukhara, Khiva)
- expedia.com / expedia regional indexes, incl. Xorazm Region
- hotels.com city indexes and Khiva/Urgench lists
- booking.com city indexes (Tashkent, Buxoro, Samarqand, Khiwa, Urganch)
- travelmyth Tashkent and Bukhara rankings
- lonelyplanet.com Khiva pages
- orexca.com, advantour.com, centralasia-travel.com directories
- priceline, hotelplanner, businesstravelnews (chain properties, room counts)

`hotel_class_source` per row: `ota_listing` (a page showed the stars),
`brand_standard` (chain classification), `estimated` (segment inference — check
these first), `osm_stars` (written later by `01_fetch_osm.py`).

## 2. Coordinates, addresses, amenities, phone, website

Not sourced here. Resolved at run time from **OpenStreetMap** via Overpass
(`01_fetch_osm.py`) and **Nominatim** (`02_geocode_gaps.py`), the latter guarded
by a bounding box and a distance-from-city-centre check.

OSM data is © OpenStreetMap contributors, **ODbL 1.0**.
<https://www.openstreetmap.org/copyright>

No coordinate in this dataset was typed from memory or estimated.

## 3. Review scores

`data/hotel_reviews.csv` holds 83 observations covering 63 properties, each a
*(platform, score, sample size)* triple read off a public listing page in
Nov 2026 and normalised to 0–10. Platforms represented: booking.com, expedia,
hotels.com, trip.com, travelmyth, priceline.

**Scores and counts are facts and are stored. Review text is not.** Review
prose is the author's copyright, licensed to the platform that hosts it;
Google's Places policy further restricts caching Places content and requires
author attribution beside anything displayed. `04_fetch_reviews.py` retrieves
text live from APIs that licence it, and `05_validate.py` fails the build if
review prose is ever written into the tables.

**Nothing was invented.** Fabricated reviews would be the worst possible
failure for a product whose users choose a hotel by reading them.

### Why one score per hotel would have been wrong

Platforms disagree, sometimes sharply:

| Hotel | readings |
|---|---|
| Mercure Bukhara Old Town | Expedia 9.4 (121) · Booking 9.0 (1001) · Travelmyth 8.9 |
| Islambek Khiva | Expedia 6.0 (8) · Booking 8.3 (139) |
| Hotel Malika Bukhara | Expedia 9.0 (114) · Travelmyth 9.0 · Trip.com 8.1 |
| Arkanchi Hotel | Expedia 9.4 (154) · Hotels.com 9.2 (147) |

So each observation keeps its own source and the consensus is count-weighted,
de-duplicated per platform, and published alongside its min/max and a
confidence band. See `scripts/_reviews.py`, tested in `scripts/test_reviews.py`.

### The confidence band is not decoration

Pakhlavon Hotel shows 10.0 from **one** review; Arkanchi shows 9.3 from **301**.
Any ranking on raw score puts the anecdote first. Rank by
`(review_confidence, review_score)`.

## 4. Price bands

Per-class USD bands and per-city multipliers in `scripts/_seed.py`, synthesised
from published 2026 figures:

- trip.com Samarkand averages: 3★ ≈ $68, 4★ ≈ $126, 5★ ≈ $267–275 per night
- tourfixer.uz 2026 budget guide: Tashkent $40–70, Samarkand $35–60,
  Bukhara $30–55, Khiva $25–45; hostel dorm $5–10; private room $15–25
- inbetweentravels.com 2026: guesthouse €30–60, boutique €60–100,
  Tashkent luxury from €100
- hotelscombined / momondo country averages (≈ $133/night nationally)
- anchors from listing pages: Hilton Tashkent City from $204, JW Marriott
  Tashkent from $306, Swissôtel Tashkent from $122, Mercure Bukhara from $110,
  Boutique Hotel Minzifa from $40–53

One SEO-style aggregator quoting $260–380/night for properties six other
sources placed at $28–69 was discarded entirely.

**Exchange rate:** 1 USD = 12,023.61 UZS, official Central Bank of Uzbekistan
rate for 17 Nov 2026. The som appreciated for several consecutive months into
late 2026, so this moves; it is pinned with its date in `FX` and every rate row
carries `fx_rate_usd_uzs` and `fx_as_of`.

Bands exclude taxes, assume a 3-night April 2027 stay, and are flagged
`is_estimate=1`. Good for sorting, filtering and "from ~X UZS" labels. Not
bookable prices.

## 5. Landmark anchors

`data/landmarks.csv` holds 13 well-known sight coordinates (Registan,
Ichan Qala, Po-i-Kalyan, Amir Temur Square and so on), used **only** to compute
`distance_to_landmark_m`. They are never a property coordinate.
`03_enrich_distances.py --verify-landmarks` re-resolves each against Nominatim
and reports any sitting more than 400 m from the stored value.

## 6. Not included

- Live or bookable prices, availability, cancellation terms
- Review text (see §3), reviewer names or profiles
- Room-type inventory
- Any photograph — v2 ships no images by request
- Canonical per-property booking URLs (`booking_url` is a search deeplink)

## 7. Verification performed

- `05_validate.py` fault-tested by injection. All 16 faults detected:
  out-of-range review score, un-normalised 0–5 scale left unconverted, negative
  review count, orphan observation, review prose smuggled into a column,
  consensus drifted from its observations, confidence band inconsistent with
  sample size, wrong `distance_to_centre_m`, a landmark from another city, a
  `nearest_landmark` that was not the nearest, plus the pricing and geo faults
  carried over from v1.
- `scripts/test_reviews.py` — aggregation suite: sample-size weighting,
  per-source de-duplication, three-way disagreement, count-less observations,
  all confidence-band boundaries, scale normalisation, division-by-zero edges,
  and the invariant that a consensus always lies inside its own min/max.
- `scripts/test_match.py` — 22 real transliteration and near-miss name pairs, a
  symmetry check, and a one-to-one feed-assignment fixture.
- Both suites run offline and pass.
