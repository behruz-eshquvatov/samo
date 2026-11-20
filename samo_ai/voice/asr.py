"""Speech to text behind the `ASR` interface.

Input from the app: PCM16, 16 kHz, mono (raw), or a WAV/Ogg container. Providers:
- MockASR: treats the bytes as UTF-8 text (tests and CLI).
- DeepgramASR: Deepgram Nova-2 pre-recorded REST API (world languages).
- AzureASR: Azure Speech short-audio REST API, `uz-UZ` for Uzbek.
- OpenAICompatASR: any `/audio/transcriptions` endpoint, e.g. Whisper on Groq's free tier.

Endpoints and parameters follow each provider's public docs; verify them against the current
docs before production.
"""

from __future__ import annotations

import io
import logging
import wave
from dataclasses import dataclass
from typing import Protocol

import httpx

logger = logging.getLogger(__name__)
SAMPLE_RATE = 16_000


class ASRError(Exception):
    pass


@dataclass
class Transcript:
    text: str
    language: str
    confidence: float
    seconds: float


def pcm_seconds(audio: bytes) -> float:
    """Duration of raw PCM16 mono 16 kHz audio (containers are estimated the same way)."""
    return len(audio) / (SAMPLE_RATE * 2)


def to_wav(audio: bytes) -> bytes:
    """Wrap raw PCM16 in a WAV header; pass containers through unchanged."""
    if audio[:4] in (b"RIFF", b"OggS"):
        return audio
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(SAMPLE_RATE)
        wav.writeframes(audio)
    return buffer.getvalue()


def content_type(audio: bytes) -> str:
    return "audio/ogg" if audio[:4] == b"OggS" else "audio/wav"


class ASR(Protocol):
    async def transcribe_detailed(self, audio: bytes, lang_hint: str | None) -> Transcript: ...


async def transcribe(asr: ASR, audio: bytes, lang_hint: str | None) -> tuple[str, str]:
    """The spec's interface: (text, language)."""
    result = await asr.transcribe_detailed(audio, lang_hint)
    return result.text, result.language


class MockASR:
    async def transcribe_detailed(self, audio: bytes, lang_hint: str | None) -> Transcript:
        try:
            text = audio.decode("utf-8").strip()
        except UnicodeDecodeError:
            text = ""
        from samo_ai.nlp.language import detect_language

        language = detect_language(text, fallback=lang_hint or "en") if text else (lang_hint or "en")
        return Transcript(text=text, language=language, confidence=1.0 if text else 0.0, seconds=len(audio) / 32_000)


class DeepgramASR:
    URL = "https://api.deepgram.com/v1/listen"

    def __init__(self, api_key: str, client: httpx.AsyncClient | None = None, model: str = "nova-2") -> None:
        self._key = api_key
        self._model = model
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=3.0))

    async def transcribe_detailed(self, audio: bytes, lang_hint: str | None) -> Transcript:
        params = {"model": self._model, "smart_format": "true", "punctuate": "true"}
        if lang_hint:
            params["language"] = lang_hint
        else:
            params["detect_language"] = "true"
        body = to_wav(audio)
        try:
            response = await self._client.post(self.URL, params=params, content=body, headers={
                "Authorization": f"Token {self._key}", "Content-Type": content_type(body)})
        except httpx.HTTPError as error:
            raise ASRError(f"Deepgram unreachable: {error}") from error
        if response.status_code >= 400:
            raise ASRError(f"Deepgram HTTP {response.status_code}")
        data = response.json()
        channel = data["results"]["channels"][0]
        best = channel["alternatives"][0]
        language = channel.get("detected_language") or lang_hint or "en"
        seconds = float(data.get("metadata", {}).get("duration") or pcm_seconds(audio))
        return Transcript(best.get("transcript", "").strip(), language[:2], float(best.get("confidence", 0.0)), seconds)


class AzureASR:
    """Azure short-audio REST (up to 60 s), detailed format for a confidence score."""

    LOCALES = {"uz": "uz-UZ", "ru": "ru-RU", "en": "en-US", "de": "de-DE", "fr": "fr-FR", "zh": "zh-CN"}

    def __init__(self, key: str, region: str, client: httpx.AsyncClient | None = None) -> None:
        self._key = key
        self._url = f"https://{region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1"
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=3.0))

    async def transcribe_detailed(self, audio: bytes, lang_hint: str | None) -> Transcript:
        language = lang_hint or "uz"
        body = to_wav(audio)
        headers = {"Ocp-Apim-Subscription-Key": self._key, "Accept": "application/json",
                   "Content-Type": "audio/ogg; codecs=opus" if body[:4] == b"OggS" else "audio/wav; codecs=audio/pcm; samplerate=16000"}
        try:
            response = await self._client.post(self._url, params={"language": self.LOCALES.get(language, language), "format": "detailed"},
                                               content=body, headers=headers)
        except httpx.HTTPError as error:
            raise ASRError(f"Azure STT unreachable: {error}") from error
        if response.status_code >= 400:
            raise ASRError(f"Azure STT HTTP {response.status_code}")
        data = response.json()
        if data.get("RecognitionStatus") != "Success":
            return Transcript("", language, 0.0, pcm_seconds(audio))
        best = (data.get("NBest") or [{}])[0]
        text = best.get("Display") or data.get("DisplayText", "")
        return Transcript(text.strip(), language, float(best.get("Confidence", 0.0)), data.get("Duration", 0) / 1e7 or pcm_seconds(audio))


class OpenAICompatASR:
    """Whisper-style `/audio/transcriptions` (Groq, a local whisper server, ...)."""

    def __init__(self, base_url: str, api_key: str | None, model: str, client: httpx.AsyncClient | None = None) -> None:
        self._url = base_url.rstrip("/") + "/audio/transcriptions"
        self._headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        self._model = model
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=3.0))

    async def transcribe_detailed(self, audio: bytes, lang_hint: str | None) -> Transcript:
        body = to_wav(audio)
        data = {"model": self._model, "response_format": "verbose_json"}
        if lang_hint:
            data["language"] = lang_hint
        try:
            response = await self._client.post(self._url, data=data, headers=self._headers,
                                               files={"file": ("audio.wav", body, content_type(body))})
        except httpx.HTTPError as error:
            raise ASRError(f"ASR unreachable: {error}") from error
        if response.status_code >= 400:
            raise ASRError(f"ASR HTTP {response.status_code}")
        result = response.json()
        language = result.get("language") or lang_hint or "en"
        language = {"uzbek": "uz", "russian": "ru", "english": "en", "german": "de", "french": "fr"}.get(language.lower(), language[:2])
        return Transcript(result.get("text", "").strip(), language, 1.0, float(result.get("duration") or pcm_seconds(audio)))


class FallbackASR:
    """Try the primary provider; on failure, the fallback once."""

    def __init__(self, primary: ASR, fallback: ASR) -> None:
        self.primary = primary
        self.fallback = fallback

    async def transcribe_detailed(self, audio: bytes, lang_hint: str | None) -> Transcript:
        try:
            return await self.primary.transcribe_detailed(audio, lang_hint)
        except ASRError as error:
            logger.warning("primary ASR failed (%s); trying fallback", error)
            return await self.fallback.transcribe_detailed(audio, lang_hint)
