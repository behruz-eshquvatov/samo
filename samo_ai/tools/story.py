"""GPS audio guide: the verified story of the closest monument and which side it is on.

The app detects that the guest is near a monument and calls the core with lat, lng and
heading. The side (left, right, ahead, behind) is computed here; the LLM only shortens the
story and adds the direction phrase.
"""

from __future__ import annotations

from samo_ai.knowledge.rag import KnowledgeBase
from samo_ai.nlp.bearing import direction_phrase, initial_bearing_deg, relative_side

STORY_RADIUS_M = 300


def nearby_story(kb: KnowledgeBase, lat: float, lng: float, heading: float | None, language: str,
                 radius_m: float = STORY_RADIUS_M) -> dict:
    """The story dict for the tool result, or {'result': 'no landmark nearby'}."""
    found = kb.nearest(lat, lng, radius_m)
    if found is None:
        return {"result": "no landmark nearby"}
    base_doc, distance = found
    doc = kb.doc(base_doc.id, language) or base_doc
    story = kb.story(doc)
    if not story:
        return {"result": "no verified story for this landmark", "landmark": doc.name}
    bearing = initial_bearing_deg(lat, lng, doc.lat, doc.lng)
    side = relative_side(bearing, heading if heading is not None else bearing)
    return {
        "landmark": doc.name,
        "landmark_id": doc.id,
        "distance_m": round(distance),
        "side": side,
        "direction_phrase": direction_phrase(side, language),
        "heading_known": heading is not None,
        "story": story,
        "story_language": doc.lang,
        "verified": doc.verified,
        "sources": doc.sources,
    }
