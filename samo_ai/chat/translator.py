"""Bazaar Mode: a fast two-way interpreter between the tourist's language and Uzbek.

No tools, no retrieval, no chat history. Numbers are extracted before and after translation;
if any amount is lost or changed, the turn is marked `uncertain` and both texts are shown.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import AsyncIterator
from typing import TYPE_CHECKING, Protocol

from samo_ai.chat import texts
from samo_ai.contract import Event, TextDeltaEvent, TranslationEvent, UserContext
from samo_ai.llm.client import LLMClient, StreamEnd, TextChunk
from samo_ai.nlp.language import detect_language
from samo_ai.nlp.normalize import amount_values

if TYPE_CHECKING:
    from samo_ai.chat.engine import SamoEngine, Turn

LANGUAGE_NAMES = {"uz": "Uzbek", "ru": "Russian", "en": "English", "de": "German", "fr": "French", "zh": "Chinese"}


class Translator(Protocol):
    async def translate(self, text: str, source_lang: str, target_lang: str) -> tuple[str, int, int]:
        """Return (translation, input_tokens, output_tokens)."""


class LLMTranslator:
    """Translation through the LLM with `prompts/translator.md` (the blueprint's choice).

    A dedicated translation API can replace it by implementing `Translator`.
    """

    def __init__(self, llm: LLMClient, model: str) -> None:
        self._llm = llm
        self._model = model

    async def translate(self, text: str, source_lang: str, target_lang: str) -> tuple[str, int, int]:
        system = texts.render(
            texts.load_prompt("translator.md"),
            source_lang=source_lang,
            target_lang=target_lang,
            target_name=LANGUAGE_NAMES.get(target_lang, target_lang),
        )
        parts: list[str] = []
        input_tokens = output_tokens = 0
        async for event in self._llm.stream([{"role": "user", "content": text}], [], system=system, model=self._model, max_tokens=400):
            if isinstance(event, TextChunk):
                parts.append(event.text)
            elif isinstance(event, StreamEnd):
                input_tokens, output_tokens = event.input_tokens, event.output_tokens
        return "".join(parts).strip(), input_tokens, output_tokens


def numbers_preserved(source: str, target: str) -> bool:
    """Every amount in `source` appears in `target` (as digits or words, in any of uz/ru/en)."""
    expected = Counter(round(value, 2) for value in amount_values(source))
    found = Counter(round(value, 2) for value in amount_values(target))
    return not (expected - found)


def directions(text: str, ctx: UserContext) -> tuple[str, str]:
    """(source, target): Uzbek speech goes to the tourist's language, anything else into Uzbek."""
    tourist = ctx.language if ctx.language != "uz" else "en"
    detected = detect_language(text, fallback=tourist)
    return ("uz", tourist) if detected == "uz" else (detected, "uz")


async def run_translator(engine: SamoEngine, turn: Turn, text: str, ctx: UserContext) -> AsyncIterator[Event]:
    if event := turn.mascot.update(outfit="merchant"):
        yield event
    if not text.strip():
        if event := turn.mascot.update(emotion="happy"):
            yield event
        yield TextDeltaEvent(text=texts.message("bazaar_on", turn.language))
        return
    source, target = directions(text, ctx)
    translated, input_tokens, output_tokens = await engine.translator.translate(text, source, target)
    turn.usage.input_tokens += input_tokens
    turn.usage.output_tokens += output_tokens
    uncertain = not translated or not numbers_preserved(text, translated)
    yield TranslationEvent(source_lang=source, target_lang=target, source_text=text,
                           target_text=translated or text, uncertain=uncertain)
    if event := turn.mascot.update(emotion="skeptical" if uncertain else "happy"):
        yield event
    if translated:
        turn.language = target  # the spoken text is in the target language
        yield TextDeltaEvent(text=translated)
