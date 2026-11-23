"""The voice pipeline around `handle_message`.

    audio → ASR → transcript event → handle_message events → each finished sentence → TTS → audio event

The first sentence goes to TTS as soon as it is complete, which keeps time-to-first-audio low.
Each stage is timed separately and reported in the `done` event.
"""

from __future__ import annotations

import logging
import re
import time
from collections.abc import AsyncIterator

from samo_ai.chat import texts
from samo_ai.chat.engine import SamoEngine
from samo_ai.chat.mascot import time_of_day
from samo_ai.config import Settings
from samo_ai.contract import AudioEvent, DoneEvent, ErrorEvent, Event, MascotEvent, TranscriptEvent, UserContext
from samo_ai.voice.asr import ASRError
from samo_ai.voice.cache import Cache, InMemoryCache
from samo_ai.voice.tts import TTSError
from samo_ai.voice.voices import VoiceRouter

logger = logging.getLogger(__name__)

_SENTENCE_END = re.compile(r"(?<!\d)([.!?…。！？]+)[\"')\]]*(\s+|$)")
_ABBREVIATIONS = {"mr.", "mrs.", "dr.", "st.", "e.g.", "i.e.", "etc.", "vs.", "km.", "т.е.", "т.д.", "г.", "ул."}
_URL = re.compile(r"https?://\S+|www\.\S+")
_LINK = re.compile(r"\[([^\]]*)\]\([^)]*\)")
_MARKDOWN = re.compile(r"[*_`#>|~]+|^\s*[-•]\s+", re.MULTILINE)
_EMOJI = re.compile("[\U0001F000-\U0001FAFF\U00002600-\U000027BF\U0001F900-\U0001F9FF️‍]+")


class SentenceSplitter:
    """Collects streamed text and returns complete sentences as soon as they end."""

    def __init__(self, min_chars: int = 12) -> None:
        self._buffer = ""
        self._min_chars = min_chars

    def feed(self, text: str) -> list[str]:
        self._buffer += text
        sentences: list[str] = []
        start = 0
        for match in _SENTENCE_END.finditer(self._buffer):
            if not match.group(2):  # punctuation at the very end: the next chunk may continue it
                break
            candidate = self._buffer[start : match.end()].strip()
            last_word = candidate.split()[-1].lower() if candidate.split() else ""
            if last_word in _ABBREVIATIONS or len(candidate) < self._min_chars:
                continue
            sentences.append(candidate)
            start = match.end()
        self._buffer = self._buffer[start:]
        return sentences

    def flush(self) -> str | None:
        rest = self._buffer.strip()
        self._buffer = ""
        return rest or None


def clean_for_tts(text: str) -> str:
    """Safety net before TTS: remove URLs, markdown and emojis even though the prompt forbids them."""
    text = _LINK.sub(lambda m: m.group(1), text)  # keep the link text, drop the address
    text = _URL.sub("", text)
    text = _MARKDOWN.sub("", text)
    text = _EMOJI.sub("", text)
    return re.sub(r"\s{2,}", " ", text).strip()


class VoicePipeline:
    def __init__(self, engine: SamoEngine, settings: Settings, cache: Cache | None = None) -> None:
        self.engine = engine
        self.settings = settings
        self.voices = VoiceRouter.from_settings(settings, cache or InMemoryCache())

    async def handle_audio(self, audio: bytes, ctx: UserContext, history: list[dict], *,
                           lang_hint: str | None = None) -> AsyncIterator[Event]:
        """One voice turn. `lang_hint` fixes the language (Bazaar Mode buttons); default is ctx.language."""
        started = time.perf_counter()
        hint = lang_hint or ctx.language

        def elapsed() -> float:
            return round((time.perf_counter() - started) * 1000, 1)

        try:
            transcript = await self.voices.asr_for(hint).transcribe_detailed(audio, hint)
        except ASRError as error:
            logger.warning("ASR failed: %s", error)
            async for event in self._error_turn(ctx, "provider_down", hint):
                yield event
            return
        asr_ms = elapsed()
        if not transcript.text or transcript.confidence < self.settings.asr_min_confidence:
            # Do not call the LLM on empty or unreliable speech: ask the guest to repeat.
            async for event in self._error_turn(ctx, "asr_empty", hint, asr_seconds=transcript.seconds):
                yield event
            return
        yield TranscriptEvent(text=transcript.text, language=transcript.language, confidence=transcript.confidence)

        splitter = SentenceSplitter()
        speech_lang = transcript.language if transcript.language in texts.LANGUAGES_WITH_VOICE else ctx.language
        tts_chars = 0
        first_audio_ms: float | None = None
        async for event in self.engine.handle_message(transcript.text, ctx, history):
            if event.type == "translation":
                speech_lang = event.target_lang
            if event.type == "done":
                rest = splitter.flush()
                if rest:
                    audio_event = await self._speak(rest, speech_lang)
                    if audio_event:
                        tts_chars += len(audio_event.text)
                        first_audio_ms = first_audio_ms or elapsed()
                        yield audio_event
                yield self._finish(event, asr_ms, first_audio_ms, tts_chars, transcript.seconds)
                continue
            yield event
            if event.type == "text_delta":
                for sentence in splitter.feed(event.text):
                    audio_event = await self._speak(sentence, speech_lang)
                    if audio_event:
                        tts_chars += len(audio_event.text)
                        first_audio_ms = first_audio_ms or elapsed()
                        yield audio_event

    async def _speak(self, sentence: str, lang: str) -> AudioEvent | None:
        text = clean_for_tts(sentence)
        if not text:
            return None
        engine, voice = self.voices.tts_for(lang)
        try:
            data = await engine.synthesize(text, lang, voice)
        except TTSError as error:
            logger.warning("TTS failed, sending text only: %s", error)
            return None
        return AudioEvent(data=data, lang=lang, voice=voice, text=text)

    @staticmethod
    def _finish(done: DoneEvent, asr_ms: float, first_audio_ms: float | None, tts_chars: int, asr_seconds: float) -> DoneEvent:
        usage = done.usage.model_copy(update={"tts_chars": tts_chars, "asr_seconds": round(asr_seconds, 2)})
        timings = {"asr": asr_ms, **{f"llm_{k}": v for k, v in done.timings_ms.items()}}
        if first_audio_ms is not None:
            timings["first_audio"] = first_audio_ms
        return done.model_copy(update={"usage": usage, "timings_ms": timings})

    async def _error_turn(self, ctx: UserContext, code: str, lang: str, asr_seconds: float = 0.0) -> AsyncIterator[Event]:
        yield MascotEvent(time_of_day=time_of_day(ctx.local_hour), emotion="skeptical", outfit="doppi")
        message = texts.error_message(code, lang)
        yield ErrorEvent(code=code, message=message)  # type: ignore[arg-type]
        audio = await self._speak(message, lang)
        if audio:
            yield audio
        yield DoneEvent(language=lang, usage={"asr_seconds": round(asr_seconds, 2), "tts_chars": len(message)})
