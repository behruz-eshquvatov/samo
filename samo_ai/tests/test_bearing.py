import pytest

from samo_ai.knowledge.rag import KnowledgeBase
from samo_ai.nlp.bearing import direction_phrase, haversine_m, initial_bearing_deg, relative_side
from samo_ai.tools.story import nearby_story


def test_distance_between_registan_and_gur_emir():
    distance = haversine_m(39.6547, 66.9758, 39.6484, 66.9690)
    assert 850 < distance < 950


@pytest.mark.parametrize(
    ("to", "bearing"),
    [((40.0, 66.0), 0), ((39.0, 67.0), 90), ((38.0, 66.0), 180), ((39.0, 65.0), 270)],
)
def test_cardinal_bearings(to, bearing):
    result = initial_bearing_deg(39.0, 66.0, *to)
    assert min(abs(result - bearing), 360 - abs(result - bearing)) < 1


@pytest.mark.parametrize(
    ("bearing", "heading", "side"),
    [(0, 0, "ahead"), (90, 0, "right"), (180, 0, "behind"), (270, 0, "left"),
     (10, 350, "ahead"), (0, 90, "left"), (0, 270, "right"), (135, 0, "behind"), (134, 0, "right")],
)
def test_relative_side(bearing, heading, side):
    assert relative_side(bearing, heading) == side


def test_direction_phrase_in_guest_language():
    assert direction_phrase("left", "en") == "look to your left"
    assert direction_phrase("left", "uz") == "chap tomoningizga qarang"
    assert direction_phrase("right", "xx") == "look to your right"


def test_story_side_for_fixed_position(settings):
    kb = KnowledgeBase.load(settings.knowledge_dir)
    # Standing just west of the Registan (same latitude), facing north: it is on the right.
    story = nearby_story(kb, 39.6547, 66.9735, heading=0, language="en")
    assert story["landmark_id"] == "registan"
    assert story["side"] == "right"
    assert story["direction_phrase"] == "look to your right"
    # Facing south, it is on the left; the story comes in Uzbek when asked.
    story = nearby_story(kb, 39.6547, 66.9735, heading=180, language="uz")
    assert story["side"] == "left" and story["story_language"] == "uz"
    assert nearby_story(kb, 41.30, 69.30, heading=0, language="en") == {"result": "no landmark nearby"}
