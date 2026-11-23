import pytest

from samo_ai.chat.mascot import MascotLineParser, MascotState, outfit_for_tool, outfit_for_tools, time_of_day
from samo_ai.tests.conftest import collect, run, spoken


@pytest.mark.parametrize(("hour", "expected"), [(0, "night"), (5, "night"), (6, "day"), (12, "day"), (17, "day"), (18, "night"), (23, "night")])
def test_time_of_day(hour, expected):
    assert time_of_day(hour) == expected


def feed_all(parser: MascotLineParser, chunks: list[str]) -> str:
    return "".join(parser.feed(chunk) for chunk in chunks) + parser.finish()


def test_emotion_line_is_stripped_across_chunks():
    parser = MascotLineParser()
    text = feed_all(parser, ['{"emo', 'tion":"hap', 'py"}\nRegis', "ton is near."])
    assert text == "Registon is near."
    assert parser.found and parser.emotion == "happy"


def test_emotion_line_on_same_line_as_text():
    parser = MascotLineParser()
    assert feed_all(parser, ['{"emotion":"skeptical"} Not a good idea.']) == "Not a good idea."
    assert parser.emotion == "skeptical"


def test_invalid_mascot_line_never_reaches_text():
    parser = MascotLineParser()
    text = feed_all(parser, ['{"emotion": "furious"}\n', "Hello"])
    assert text == "Hello" and parser.found and parser.emotion is None
    parser = MascotLineParser()
    assert feed_all(parser, ["{broken json\nHello"]) == "Hello"


def test_missing_mascot_line_passes_text_through():
    parser = MascotLineParser()
    assert feed_all(parser, ["Hello ", "there"]) == "Hello there"
    assert not parser.found


def test_outfits_by_tool():
    assert outfit_for_tool("get_route", {}) == "scholar"
    assert outfit_for_tool("build_itinerary", {}) == "scholar"
    assert outfit_for_tool("get_landmark_info", {}) == "scholar"
    assert outfit_for_tool("search_places", {"query": "plov"}) == "chef"
    assert outfit_for_tool("search_places", {"type": "cafe"}) == "chef"
    assert outfit_for_tool("search_places", {"query": "museum"}) == "doppi"
    assert outfit_for_tools([("search_places", {"type": "restaurant"}), ("find_partners", {"category": "restaurant"})]) == "chef"


def test_mascot_state_emits_only_changes():
    state = MascotState(time_of_day="day")
    assert state.event().emotion == "thinking"
    assert state.update(emotion="thinking") is None
    assert state.update(outfit="chef").outfit == "chef"


def test_mascot_is_first_event_and_json_never_spoken(engine):
    for text, extra in [("Hi!", {}), ("Tell me about Registan", {}), ("I'm hungry", {"lat": 41.3111, "lng": 69.2797})]:
        events, _ = run(collect(engine, text, **extra))
        assert events[0].type == "mascot" and events[0].emotion == "thinking"
        assert events[-1].type == "done"
        assert sum(e.type == "done" for e in events) == 1
        said = spoken(events)
        assert "{" not in said and "emotion" not in said


def test_night_mode(engine):
    events, _ = run(collect(engine, "Hello", local_hour=22))
    assert all(e.time_of_day == "night" for e in events if e.type == "mascot")


def test_mascot_json_inside_the_answer_is_never_spoken():
    from samo_ai.chat.mascot import MascotLineParser

    parser = MascotLineParser()
    chunks = ["Palov ", "osh", ' {"emo', 'tion":"happy"}', " Xayr."]
    spoken = "".join(parser.feed(c) for c in chunks) + parser.finish()
    assert " ".join(spoken.split()) == "Palov osh Xayr."
    assert parser.emotion == "happy"


def test_unclosed_brace_at_end_of_stream_is_flushed():
    from samo_ai.chat.mascot import MascotLineParser

    parser = MascotLineParser()
    spoken = parser.feed("Salom {x") + parser.finish()
    assert spoken == "Salom {x"
