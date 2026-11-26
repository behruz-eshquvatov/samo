"""
Shared review aggregation.

Used by 00_build_seed.py (seed observations) and 04_fetch_reviews.py (live
API observations), so a score computed at build time and one computed after a
fetch always mean the same thing.

THE PROBLEM THIS SOLVES
-----------------------
Platforms disagree about the same hotel, sometimes sharply:

    Islambek Khiva            Expedia 6.0 (8 reviews)   Booking 8.3 (139)
    Mercure Bukhara Old Town  Expedia 9.4 (121)         Booking 9.0 (1001)   Travelmyth 8.9
    Hotel Malika Bukhara      Expedia 9.0 (114)         Trip.com 8.1

Averaging them flat lets an 8-review outlier drag down a 139-review consensus.
Picking one platform throws away information. So:

  * within a source, only the reading with the largest sample counts - two
    readings scraped from the same platform must not vote twice;
  * across sources, weight by sample size;
  * keep min/max, so the UI can show "8.9-9.4 across 3 sources" rather than
    implying a precision the data does not have;
  * attach a confidence band from the total sample, so a 10.0 built on one
    review cannot outrank a 9.3 built on 301.

NO REVIEW TEXT passes through here. Review prose is the author's copyright,
licensed to the platform that hosts it. Only scores and counts - which are
facts - are aggregated and stored.
"""
from __future__ import annotations

# An observation with no published sample size still counts, but must not
# outvote a source that published a real one.
UNKNOWN_COUNT_WEIGHT = 10

CONFIDENCE_BANDS = [
    (0, "none"),
    (1, "very_low"),   # 1-9 reviews: treat as anecdote, not signal
    (10, "low"),       # 10-49
    (50, "medium"),    # 50-199
    (200, "high"),     # 200+
]

EMPTY = {
    "review_score": "", "review_count": 0, "review_sources": "",
    "review_source_count": 0, "review_score_min": "", "review_score_max": "",
    "review_confidence": "none", "review_status": "pending",
}


def confidence_for(total_count: int) -> str:
    label = CONFIDENCE_BANDS[0][1]
    for threshold, name in CONFIDENCE_BANDS:
        if total_count >= threshold:
            label = name
    return label


def normalise_score(score: float, scale_max: float) -> float:
    """Bring a rating onto the 0-10 scale (Google and TripAdvisor use 0-5)."""
    if not scale_max:
        return float(score)
    return round(float(score) * (10.0 / float(scale_max)), 2)


def aggregate(observations: list[tuple[str, float, int | None]]) -> dict:
    """
    observations: [(source, score_0_to_10, review_count_or_None), ...]
    returns the review_* fields for one hotel row.
    """
    if not observations:
        return dict(EMPTY)

    best_per_source: dict[str, tuple[float, int | None]] = {}
    for source, score, count in observations:
        if score is None:
            continue
        prior = best_per_source.get(source)
        if prior is None or (count or 0) > (prior[1] or 0):
            best_per_source[source] = (float(score), count)

    if not best_per_source:
        return dict(EMPTY)

    weighted_sum = total_weight = 0.0
    total_count = 0
    scores: list[float] = []
    for score, count in best_per_source.values():
        weight = float(count) if count else float(UNKNOWN_COUNT_WEIGHT)
        weighted_sum += score * weight
        total_weight += weight
        total_count += int(count or 0)
        scores.append(score)

    return {
        "review_score": round(weighted_sum / total_weight, 2),
        "review_count": total_count,
        "review_sources": "|".join(sorted(best_per_source)),
        "review_source_count": len(best_per_source),
        "review_score_min": min(scores),
        "review_score_max": max(scores),
        "review_confidence": confidence_for(total_count),
        "review_status": "seeded",
    }
