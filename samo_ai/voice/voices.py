"""Provider routing by language: Uzbek → Azure for ASR and TTS, other languages → Deepgram and ElevenLabs.

Samo should sound like one character in every language; the voice per provider is in config.
"""

from __future__ import annotations

from dataclasses import dataclass

from samo_ai.config import Settings
from samo_ai.voice.asr import ASR, AzureASR, DeepgramASR, FallbackASR, MockASR, OpenAICompatASR
from samo_ai.voice.cache import Cache
from samo_ai.voice.tts import TTS, AzureTTS, CachedTTS, ElevenLabsTTS, FallbackTTS, MockTTS


def _asr(name: str, settings: Settings) -> ASR:
    if name == "deepgram":
        return DeepgramASR(settings.deepgram_api_key or "")
    if name == "azure":
        return AzureASR(settings.azure_speech_key or "", settings.azure_speech_region or "")
    if name == "openai_compat":
        return OpenAICompatASR(settings.asr_base_url or "", settings.asr_api_key, settings.asr_model)
    return MockASR()


def _tts(name: str, settings: Settings) -> TTS:
    if name == "elevenlabs":
        return ElevenLabsTTS(settings.elevenlabs_api_key or "")
    if name == "azure":
        return AzureTTS(settings.azure_speech_key or "", settings.azure_speech_region or "")
    return MockTTS()


@dataclass
class VoiceRouter:
    settings: Settings
    asr_world: ASR
    asr_uz: ASR
    tts_world: TTS
    tts_uz: TTS

    @classmethod
    def from_settings(cls, settings: Settings, cache: Cache) -> VoiceRouter:
        def with_asr_fallback(asr: ASR) -> ASR:
            if settings.asr_fallback_provider:
                return FallbackASR(asr, _asr(settings.asr_fallback_provider, settings))
            return asr

        def with_tts_fallback(tts: TTS) -> TTS:
            if settings.tts_fallback_provider:
                tts = FallbackTTS(tts, _tts(settings.tts_fallback_provider, settings))
            return CachedTTS(tts, cache)

        return cls(
            settings=settings,
            asr_world=with_asr_fallback(_asr(settings.asr_provider, settings)),
            asr_uz=with_asr_fallback(_asr(settings.asr_provider_uz, settings)),
            tts_world=with_tts_fallback(_tts(settings.tts_provider, settings)),
            tts_uz=with_tts_fallback(_tts(settings.tts_provider_uz, settings)),
        )

    def asr_for(self, lang: str | None) -> ASR:
        return self.asr_uz if lang == "uz" else self.asr_world

    def tts_for(self, lang: str) -> tuple[TTS, str]:
        """(engine, voice) for a language."""
        if lang == "uz":
            return self.tts_uz, self.settings.tts_voice_uz
        return self.tts_world, self.settings.tts_voice
