import pytest

from samo_ai.contract import UserContext
from samo_ai.nlp.language import detect_language
from samo_ai.nlp.router import categories_in, has_immediate_need, route, split_preferences, strip_translate_trigger


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Where can I eat plov nearby?", "en"),
        ("Где можно поесть плов?", "ru"),
        ("Qayerda osh yesam bo'ladi?", "uz"),
        ("Бу ўзбекча матн, қанча турад?", "uz"),
        ("Wo kann ich essen, bitte?", "de"),
        ("Où est le bazar, s'il vous plaît, merci", "fr"),
        ("这个多少钱", "zh"),
    ],
)
def test_detect_language(text, expected):
    assert detect_language(text) == expected


def test_short_text_falls_back_to_previous_language():
    assert detect_language("ok", fallback="ru") == "ru"
    assert detect_language("Registan", fallback="uz") == "uz"
    assert detect_language("", fallback="de") == "de"


def test_categories_and_preferences():
    assert "museum" in categories_in("no museums, more food")
    likes, dislikes = split_preferences("I hate museums, love plov and bazaars")
    assert "museum" in dislikes and "gallery" in dislikes
    assert "restaurant" in likes and "market" in likes
    likes, dislikes = split_preferences("Без музеев, больше еды")
    assert "museum" in dislikes and "restaurant" in likes


def test_translate_trigger_switches_to_translator():
    triggered, rest = strip_translate_trigger("Translate to Uzbek: how much is this?")
    assert triggered and rest == "how much is this?"
    path = route("Переведи на узбекский: сколько стоит?", UserContext(session_id="x"))
    assert path.mode == "translator" and path.text == "сколько стоит?"


def test_route_small_talk_uses_fast_model():
    ctx = UserContext(session_id="x")
    assert route("Hi! Thanks", ctx).use_fast_model
    assert not route("Plan 2 days in Samarkand", ctx).use_fast_model


def test_immediate_need():
    assert has_immediate_need("and I'm hungry now")
    assert has_immediate_need("qornim och, hozir")
    assert not has_immediate_need("I know a lot about history")
