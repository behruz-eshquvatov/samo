"""Text to speech behind the `TTS` interface, with an audio cache.

- MockTTS: returns marker bytes (tests and CLI).
- ElevenLabsTTS: Flash v2.5 (world languages); `voice` is an ElevenLabs voice ID.
- AzureTTS: Azure Neural voices, e.g. uz-UZ-SardorNeural or uz-UZ-MadinaNeural for Uzbek.

Endpoints follow the providers' public docs; verify them against the current docs before production.
"""

from __future__ import annotations

import logging
from typing import Protocol
from xml.sax.saxutils import escape

import httpx

from samo_ai.voice.cache import Cache, make_key

logger = logging.getLogger(__name__)
AUDIO_CACHE_TTL_S = 7 * 24 * 3600


class TTSError(Exception):
    pass


class TTS(Protocol):
    async def synthesize(self, text: str, lang: str, voice: str) -> bytes: ...


class MockTTS:
    async def synthesize(self, text: str, lang: str, voice: str) -> bytes:
        return f"MOCKAUDIO[{lang}|{voice}]:{text}".encode()


class ElevenLabsTTS:
    BASE = "https://api.elevenlabs.io/v1/text-to-speech"

    def __init__(self, api_key: str, model: str = "eleven_flash_v2_5", client: httpx.AsyncClient | None = None) -> None:
        self._key = api_key
        self._model = model
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=3.0))

    async def synthesize(self, text: str, lang: str, voice: str) -> bytes:
        payload = {"text": text, "model_id": self._model, "language_code": lang}
        try:
            response = await self._client.post(f"{self.BASE}/{voice}", params={"output_format": "mp3_44100_128"},
                                               json=payload, headers={"xi-api-key": self._key, "Accept": "audio/mpeg"})
        except httpx.HTTPError as error:
            raise TTSError(f"ElevenLabs unreachable: {error}") from error
        if response.status_code >= 400:
            raise TTSError(f"ElevenLabs HTTP {response.status_code}")
        return response.content


class AzureTTS:
    LOCALES = {"uz": "uz-UZ", "ru": "ru-RU", "en": "en-US", "de": "de-DE", "fr": "fr-FR", "zh": "zh-CN"}

    def __init__(self, key: str, region: str, client: httpx.AsyncClient | None = None) -> None:
        self._key = key
        self._url = f"https://{region}.tts.speech.microsoft.com/cognitiveservices/v1"
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(10.0, connect=3.0))

    async def synthesize(self, text: str, lang: str, voice: str) -> bytes:
        locale = self.LOCALES.get(lang, "en-US")
        ssml = (f"<speak version='1.0' xml:lang='{locale}'><voice name='{escape(voice)}'>"
                f"<lang xml:lang='{locale}'>{escape(text)}</lang></voice></speak>")
        headers = {"Ocp-Apim-Subscription-Key": self._key, "Content-Type": "application/ssml+xml",
                   "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3", "User-Agent": "samo-ai"}
        try:
            response = await self._client.post(self._url, content=ssml.encode("utf-8"), headers=headers)
        except httpx.HTTPError as error:
            raise TTSError(f"Azure TTS unreachable: {error}") from error
        if response.status_code >= 400:
            raise TTSError(f"Azure TTS HTTP {response.status_code}")
        return response.content


class CachedTTS:
    """Cache synthesized audio by (text, lang, voice): greetings, stories and repeated phrases."""

    def __init__(self, inner: TTS, cache: Cache) -> None:
        self.inner = inner
        self.cache = cache

    async def synthesize(self, text: str, lang: str, voice: str) -> bytes:
        key = make_key("tts", text, lang, voice)
        cached = self.cache.get(key)
        if cached is not None:
            return cached
        audio = await self.inner.synthesize(text, lang, voice)
        self.cache.set(key, audio, ttl_s=AUDIO_CACHE_TTL_S)
        return audio


class FallbackTTS:
    def __init__(self, primary: TTS, fallback: TTS) -> None:
        self.primary = primary
        self.fallback = fallback

    async def synthesize(self, text: str, lang: str, voice: str) -> bytes:
        try:
            return await self.primary.synthesize(text, lang, voice)
        except TTSError as error:
            logger.warning("primary TTS failed (%s); trying fallback", error)
            return await self.fallback.synthesize(text, lang, voice)
