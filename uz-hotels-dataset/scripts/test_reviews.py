#!/usr/bin/env python3
"""
test_reviews.py - regression tests for review aggregation.

    python test_reviews.py

No framework, no network. Run after touching _reviews.py: a regression here
changes how hotels rank in the app.

Cases are real disagreements from this dataset.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _reviews import aggregate, confidence_for, normalise_score  # noqa: E402

failures: list[str] = []


def check(label: str, condition: bool, detail: str = "") -> None:
    print(f"  {'ok  ' if condition else 'FAIL'}  {label}")
    if not condition:
        failures.append(f"{label}{(' - ' + detail) if detail else ''}")


def main() -> int:
    print("sample-size weighting")
    # Islambek Khiva: Expedia 6.0 on 8 reviews vs Booking 8.3 on 139.
    # A flat mean would give 7.15 and badly misrepresent the property.
    r = aggregate([("expedia", 6.0, 8), ("booking.com", 8.3, 139)])
    check("139-review score dominates an 8-review outlier",
          8.0 < r["review_score"] < 8.3, f"got {r['review_score']}")
    check("flat mean (7.15) is NOT used", abs(r["review_score"] - 7.15) > 0.5)
    check("total count sums", r["review_count"] == 147)
    check("spread is preserved for the UI",
          (r["review_score_min"], r["review_score_max"]) == (6.0, 8.3))

    print("\nper-source de-duplication")
    # Two Expedia readings must not let one platform vote twice.
    one = aggregate([("expedia", 9.4, 43)])
    two = aggregate([("expedia", 9.4, 43), ("expedia", 9.6, 19)])
    check("same source twice collapses to its largest sample",
          one["review_score"] == two["review_score"] == 9.4,
          f"{one['review_score']} vs {two['review_score']}")
    check("source count stays 1", two["review_source_count"] == 1)

    print("\nthree-way disagreement")
    # Mercure Bukhara Old Town.
    r = aggregate([("expedia", 9.4, 121), ("booking.com", 9.0, 1001),
                   ("travelmyth", 8.9, None)])
    check("consensus pulled toward the 1001-review source",
          9.0 <= r["review_score"] <= 9.1, f"got {r['review_score']}")
    check("three sources recorded", r["review_source_count"] == 3)
    check("sources listed alphabetically",
          r["review_sources"] == "booking.com|expedia|travelmyth")

    print("\nunknown sample sizes")
    r = aggregate([("travelmyth", 9.6, None)])
    check("a count-less observation still produces a score",
          r["review_score"] == 9.6)
    check("but contributes 0 to review_count", r["review_count"] == 0)
    check("and lands in the lowest confidence band",
          r["review_confidence"] == "none", f"got {r['review_confidence']}")
    # A big real sample must outweigh a count-less perfect score.
    r = aggregate([("travelmyth", 10.0, None), ("booking.com", 8.0, 500)])
    check("500 real reviews outweigh a count-less 10.0",
          r["review_score"] < 8.1, f"got {r['review_score']}")

    print("\nconfidence bands")
    for count, expected in [(0, "none"), (1, "very_low"), (9, "very_low"),
                            (10, "low"), (49, "low"), (50, "medium"),
                            (199, "medium"), (200, "high"), (2496, "high")]:
        check(f"{count} reviews -> {expected}",
              confidence_for(count) == expected,
              f"got {confidence_for(count)}")
    # The reason the bands exist at all.
    noise = aggregate([("expedia", 10.0, 1)])
    signal = aggregate([("expedia", 9.4, 154), ("hotels.com", 9.2, 147)])
    check("a 10.0 from 1 review is very_low while 9.3 from 301 is high",
          noise["review_confidence"] == "very_low"
          and signal["review_confidence"] == "high")
    check("so the UI can rank by (confidence, score) and not surface noise",
          noise["review_score"] > signal["review_score"]
          and noise["review_confidence"] != signal["review_confidence"])

    print("\nscale normalisation")
    check("Google/TripAdvisor 4.6/5 -> 9.2/10", normalise_score(4.6, 5.0) == 9.2)
    check("a 0-10 score passes through", normalise_score(8.8, 10.0) == 8.8)
    check("5.0/5 -> 10.0", normalise_score(5.0, 5.0) == 10.0)

    print("\nedge cases")
    empty = aggregate([])
    check("no observations -> pending", empty["review_status"] == "pending")
    check("no observations -> blank score", empty["review_score"] == "")
    check("None scores are ignored", aggregate([("x", None, 5)])["review_status"]
          == "pending")
    r = aggregate([("a", 8.0, 0)])
    check("a zero count does not divide by zero", r["review_score"] == 8.0)

    print("\nconsensus always sits inside its own range")
    for observations in (
        [("expedia", 6.0, 8), ("booking.com", 8.3, 139)],
        [("expedia", 9.4, 121), ("booking.com", 9.0, 1001), ("t", 8.9, None)],
        [("a", 10.0, 1), ("b", 7.0, 900), ("c", 8.5, 40)],
    ):
        r = aggregate(observations)
        inside = r["review_score_min"] <= r["review_score"] <= r["review_score_max"]
        check(f"{[o[1] for o in observations]} -> {r['review_score']} in "
              f"[{r['review_score_min']}, {r['review_score_max']}]", inside)

    print("-" * 60)
    if failures:
        print(f"FAILED ({len(failures)}):")
        for failure in failures:
            print(f"  {failure}")
        return 1
    print("PASSED - review aggregation behaves as specified")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
