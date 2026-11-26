#!/usr/bin/env python3
"""
test_match.py - regression tests for the property-name matcher.

    python test_match.py

No test framework needed. Run it after touching _match.py: a regression here
means hotels silently get each other's coordinates or photos.

Cases are real pairs from this dataset, including the transliteration variants
that OSM and affiliate feeds actually use, and the near-miss pairs that naive
string similarity gets wrong.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _match import (  # noqa: E402
    MATCH_THRESHOLD_LOOSE, assign_feed_to_hotels, match_score, normalize_name,
    register_city_tokens,
)
from _seed import CITIES  # noqa: E402

for _display, _uz, *_rest in CITIES.values():
    register_city_tokens(_display, _uz)

# (left, right, should_match, why)
CASES = [
    # --- must match: real naming variation -------------------------------- #
    ("Hotel Jipek Joli", "Jipek Joli", True, "leading 'Hotel' dropped"),
    ("Hotel Jipek Joli", "Jipek Joli Inn", True, "trailing 'Inn' added"),
    ("Movenpick Samarkand", "Mövenpick Samarkand", True, "diacritic"),
    ("Swissotel Tashkent", "Swissôtel Tashkent", True, "diacritic"),
    ("Hilton Samarkand Regency", "Hilton Samarkand Regency Hotel", True, "suffix"),
    ("Ulli Oy Boutique Hotel & Terrace", "Ulli Oy Hotel and Terrace", True, "ampersand"),
    ("Boutique Hotel Minzifa", "Minzifa Boutique Hotel", True, "word order"),
    ("Hotel BEK Khiva", "BEK Khiva Hotel", True, "word order"),
    ("Orient Star Varakhsha", "Orient Star Varaxsha", True, "kh/x transliteration"),
    ("Kavsar Boutique Hotel", "Kavsar Hotel", True, "'Boutique' dropped"),
    ("Zarafshon Hotel", "Sahid Zarafshon Hotel", True, "brand prefix added"),
    ("Reikartz Khiva Palace", "Reikartz Khiva Palace", True, "identical"),
    ("Hotel Uzbekistan", "Hotel Uzbekistan", True, "identical"),
    ("Hilton Garden Inn Samarkand", "Hilton Garden Inn Samarkand Sogd", True, "sub-brand"),

    # --- must NOT match: naive similarity gets these wrong ------------------ #
    ("Grand Mir Hotel", "Garnet Mir Hotel", False, "difflib 0.839, different hotels"),
    ("Sharq Hotel Khiva", "Sharq Hotel Urgench", False, "difflib 0.722, different cities"),
    ("Hotel Malika Bukhara", "Hotel Bukhara", False, "difflib 0.788, different hotels"),
    ("Hilton Tashkent City", "Hyatt Regency Tashkent", False, "different chains"),
    ("Asia Khiva", "Asia Hotel Fergana", False, "same word, different city"),
    ("Hotel Minor", "Hotel Minzifa", False, "similar stems"),
    ("Shaherezada Boutique Hotel", "Shaherezade Garden", False, "different properties"),
    ("Jipek Joli Inn", "Hotel Jipek Joli", True, "symmetry of case 2"),
]


# --------------------------------------------------------------------------- #
# One-to-one feed assignment. These exact cases were real bugs: a per-hotel
# loop gave Hotel Jipek Joli and Jipek Joli Inn identical photographs, and
# matched Sharq Hotel Khiva against a feed row for the Urgench property.
# --------------------------------------------------------------------------- #
FEED_HOTELS = [
    {"hotel_id": "uz-tas-013", "hotel_name": "Grand Mir Hotel", "city": "Tashkent"},
    {"hotel_id": "uz-tas-014", "hotel_name": "Garnet Mir Hotel", "city": "Tashkent"},
    {"hotel_id": "uz-nkz-002", "hotel_name": "Hotel Jipek Joli", "city": "Nukus"},
    {"hotel_id": "uz-nkz-003", "hotel_name": "Jipek Joli Inn", "city": "Nukus"},
    {"hotel_id": "uz-khv-051", "hotel_name": "Sharq Hotel Khiva", "city": "Khiva"},
    {"hotel_id": "uz-ugc-007", "hotel_name": "Sharq Hotel Urgench", "city": "Urgench"},
    {"hotel_id": "uz-smk-002", "hotel_name": "Movenpick Samarkand", "city": "Samarkand"},
    {"hotel_id": "uz-bhk-008", "hotel_name": "Orient Star Varakhsha", "city": "Bukhara"},
]
FEED_ROWS = [
    {"name": "Grand Mir Hotel", "city": "Tashkent"},          # 0
    {"name": "Garnet Mir Hotel", "city": "Tashkent"},         # 1
    {"name": "Hotel Jipek Joli", "city": "Nukus"},            # 2
    {"name": "Sharq Hotel", "city": "Urgench"},               # 3
    {"name": "Mövenpick Samarkand", "city": "Samarkand"},     # 4
    {"name": "Orient Star Varaxsha", "city": "Bukhara"},      # 5
    {"name": "Totally Unrelated Resort", "city": "Dubai"},    # 6
]
EXPECTED_ASSIGNMENT = {
    "uz-tas-013": 0,   # must not cross-match with Garnet Mir
    "uz-tas-014": 1,
    "uz-nkz-002": 2,   # wins the row outright
    # uz-nkz-003 (Jipek Joli Inn) must get NOTHING - weaker claim on row 2
    "uz-ugc-007": 3,   # city gate: only the Urgench property may claim it
    # uz-khv-051 (Sharq Hotel Khiva) must get NOTHING
    "uz-smk-002": 4,   # diacritic
    "uz-bhk-008": 5,   # kh/x transliteration
    # row 6 (Dubai) must go unused
}


def check_assignment() -> list[str]:
    assignment, contested = assign_feed_to_hotels(FEED_HOTELS, FEED_ROWS)
    problems = []
    for hotel_id, expected_idx in EXPECTED_ASSIGNMENT.items():
        actual = assignment.get(hotel_id)
        if actual != expected_idx:
            problems.append(
                f"{hotel_id}: expected feed row {expected_idx} "
                f"({FEED_ROWS[expected_idx]['name']}), got "
                f"{FEED_ROWS[actual]['name'] if actual is not None else 'nothing'}")
    for hotel_id in ("uz-nkz-003", "uz-khv-051"):
        if hotel_id in assignment:
            idx = assignment[hotel_id]
            problems.append(
                f"{hotel_id}: must stay unassigned, got {FEED_ROWS[idx]['name']}")
    if len(set(assignment.values())) != len(assignment):
        problems.append("assignment is not one-to-one: a feed row was reused")
    if 6 in assignment.values():
        problems.append("the unrelated Dubai row was assigned to a hotel")
    print(f"\nfeed assignment: {len(assignment)}/{len(FEED_HOTELS)} hotels matched, "
          f"{contested} weaker claim(s) rejected")
    for hotel in FEED_HOTELS:
        idx = assignment.get(hotel["hotel_id"])
        target = f"{FEED_ROWS[idx]['name']} ({FEED_ROWS[idx]['city']})" \
            if idx is not None else "- none (safe) -"
        print(f"  {hotel['hotel_name']:24} -> {target}")
    return problems


def main() -> int:
    width = max(len(left) for left, *_ in CASES)
    failures = []
    print(f"{'left':{width}}  {'right':34}  score  verdict")
    print("-" * (width + 56))
    for left, right, expected, why in CASES:
        score = match_score(normalize_name(left), normalize_name(right))
        got = score >= MATCH_THRESHOLD_LOOSE
        ok = got == expected
        if not ok:
            failures.append((left, right, score, expected, why))
        print(f"{left:{width}}  {right:34}  {score:.3f}  "
              f"{'match' if got else 'no':5}  {'ok' if ok else 'FAIL'}")

    # Symmetry: match_score(a, b) must equal match_score(b, a).
    asymmetric = []
    for left, right, *_ in CASES:
        a = match_score(normalize_name(left), normalize_name(right))
        b = match_score(normalize_name(right), normalize_name(left))
        if abs(a - b) > 1e-9:
            asymmetric.append((left, right, a, b))

    assignment_problems = check_assignment()

    print("-" * (width + 56))
    if assignment_problems:
        print(f"ASSIGNMENT FAILURES ({len(assignment_problems)}):")
        for problem in assignment_problems:
            print(f"  {problem}")
    if asymmetric:
        print(f"ASYMMETRIC ({len(asymmetric)}):")
        for left, right, a, b in asymmetric:
            print(f"  {left} / {right}: {a:.3f} vs {b:.3f}")
    if failures:
        print(f"FAILURES ({len(failures)}):")
        for left, right, score, expected, why in failures:
            print(f"  {left} / {right}: {score:.3f}, "
                  f"expected {'match' if expected else 'no match'} ({why})")
        return 1
    if asymmetric or assignment_problems:
        return 1
    print(f"PASSED - {len(CASES)} name cases, symmetry verified, "
          f"one-to-one feed assignment verified")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
