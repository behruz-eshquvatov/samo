from samo_ai.chat.engine import SamoEngine
from samo_ai.chat.translator import directions, numbers_preserved
from samo_ai.contract import UserContext
from samo_ai.tests.conftest import collect, run, spoken


def test_numbers_preserved_across_languages():
    assert numbers_preserved("250 ming so'm, ikkitasini olsangiz 200 mingdan", "250,000 soum, or 200,000 each for two.")
    assert numbers_preserved("Ikkitasini 400,000 so'mga", "two for four hundred thousand soum")
    assert numbers_preserved("Сто тысяч сумов", "yuz ming so'm")
    assert not numbers_preserved("250 ming so'm", "25,000 soum")
    assert not numbers_preserved("Two plates for 300,000", "Ikkita likopcha")


def test_direction_of_translation():
    ctx = UserContext(session_id="x", language="en", mode="translator")
    assert directions("How much is this plate?", ctx) == ("en", "uz")
    assert directions("Bu likopcha 250 ming so'm, aka", ctx) == ("uz", "en")
    assert directions("Сколько стоит?", UserContext(session_id="x", language="ru")) == ("ru", "uz")


class WrongNumberTranslator:
    async def translate(self, text, source_lang, target_lang):
        return "Bu 25 ming so'm", 10, 5


def test_two_way_exchange_about_a_ceramic_plate(engine):
    # Tourist → vendor
    events, _ = run(collect(engine, "How much is this plate?", mode="translator"))
    translation = next(e for e in events if e.type == "translation")
    assert (translation.source_lang, translation.target_lang) == ("en", "uz")
    assert "aka" in translation.target_text and not translation.uncertain
    assert any(e.type == "mascot" and e.outfit == "merchant" for e in events)
    assert events[-1].language == "uz"  # the spoken text is Uzbek, so TTS uses the Uzbek voice
    # Vendor → tourist, numbers survive
    events, _ = run(collect(engine, "250 ming so'm, ikkitasini olsangiz 200 mingdan beraman", mode="translator"))
    translation = next(e for e in events if e.type == "translation")
    assert (translation.source_lang, translation.target_lang) == ("uz", "en")
    assert "250,000" in translation.target_text and "200,000" in translation.target_text
    assert not translation.uncertain
    assert spoken(events) == translation.target_text


def test_changed_number_marks_translation_uncertain(engine):
    strict = SamoEngine(engine.settings, engine.llm, engine.deps, translator=WrongNumberTranslator())
    events, _ = run(collect(strict, "This plate is 250,000 soum", mode="translator"))
    translation = next(e for e in events if e.type == "translation")
    assert translation.uncertain
    assert translation.source_text == "This plate is 250,000 soum"  # both texts are shown
    assert any(e.type == "mascot" and e.emotion == "skeptical" for e in events)
