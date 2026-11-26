"""Configuration read from environment variables (and an optional `samo_ai/.env` file).

Every provider is chosen by an environment variable. A provider set to `mock` needs no key,
so the whole core runs offline for development and tests.
"""

from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
ENV_FILE = PACKAGE_DIR / ".env"


class ConfigError(RuntimeError):
    """Raised at startup when a required variable is missing or invalid."""


@dataclass(frozen=True)
class Settings:
    """All runtime settings. Build with `load_settings()`."""

    assistant_name: str = "Samo"

    # LLM
    llm_provider: str = "mock"  # mock | anthropic | openai_compat
    llm_base_url: str | None = None
    llm_api_key: str | None = field(default=None, repr=False)
    llm_model: str = "claude-haiku-5-5"
    llm_model_fast: str = "claude-haiku-5-5"
    llm_effort: str = "low"  # anthropic only: low | medium | high
    llm_thinking: str = "off"  # anthropic only: off | adaptive
    llm_timeout_s: float = 30.0
    llm_max_tokens: int = 1024
    llm_fallback_provider: str | None = None
    llm_fallback_base_url: str | None = None
    llm_fallback_api_key: str | None = field(default=None, repr=False)
    llm_fallback_model: str | None = None

    # Speech
    asr_provider: str = "mock"  # mock | deepgram | openai_compat
    asr_provider_uz: str = "mock"  # mock | azure | openai_compat
    asr_fallback_provider: str | None = None
    asr_base_url: str | None = None  # openai_compat ASR, e.g. Groq Whisper
    asr_api_key: str | None = field(default=None, repr=False)
    asr_model: str = "whisper-large-v3-turbo"
    asr_min_confidence: float = 0.45
    tts_provider: str = "mock"  # mock | elevenlabs | azure
    tts_provider_uz: str = "mock"  # mock | azure
    tts_fallback_provider: str | None = None
    tts_voice: str = "samo"
    tts_voice_uz: str = "uz-UZ-SardorNeural"
    deepgram_api_key: str | None = field(default=None, repr=False)
    elevenlabs_api_key: str | None = field(default=None, repr=False)
    azure_speech_key: str | None = field(default=None, repr=False)
    azure_speech_region: str | None = None

    # Places, partners, routing
    places_provider: str = "mock"  # mock | samo_backend
    samo_api_url: str | None = None
    places_fixture: Path = PACKAGE_DIR / "tools" / "data" / "places.json"
    partners_file: Path = PACKAGE_DIR / "tools" / "data" / "partners.json"
    prices_fixture: Path = PACKAGE_DIR / "tools" / "data" / "products_prices_usd.csv"
    routing_provider: str = "mock"  # mock | osrm
    osrm_walking_url: str | None = None
    osrm_driving_url: str | None = None
    osrm_walking_profile: str = "foot"
    osrm_driving_profile: str = "driving"

    # Knowledge base
    knowledge_dir: Path = PACKAGE_DIR / "knowledge" / "docs"
    embedding_model: str = "hashing"  # hashing | any sentence-transformers model name
    rag_min_score: float | None = None
    kb_require_verified: bool = False

    # Language and money
    usd_to_uzs: float = 12_500.0
    max_input_chars: int = 1000

    # Prices used by the eval cost report (USD). Verify against current provider pricing.
    price_llm_input_per_m: float = 0.10
    price_llm_output_per_m: float = 0.50
    price_llm_cache_read_per_m: float = 0.01
    price_asr_per_minute: float = 0.0043
    price_tts_per_1k_chars: float = 0.05


_PROVIDERS = {
    "llm_provider": {"mock", "anthropic", "openai_compat"},
    "asr_provider": {"mock", "deepgram", "openai_compat", "azure"},
    "asr_provider_uz": {"mock", "azure", "openai_compat"},
    "tts_provider": {"mock", "elevenlabs", "azure"},
    "tts_provider_uz": {"mock", "azure"},
    "places_provider": {"mock", "samo_backend"},
    "routing_provider": {"mock", "osrm"},
}


def _read_env_file(path: Path) -> dict[str, str]:
    """Parse simple KEY=VALUE lines. Real environment variables take precedence."""
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def load_settings(env: Mapping[str, str] | None = None) -> Settings:
    """Build settings from `env` (default: `samo_ai/.env` overlaid by `os.environ`).

    Raises ConfigError with a clear message if a selected provider lacks its key.
    """
    if env is None:
        merged = _read_env_file(ENV_FILE)
        merged.update(os.environ)
        env = merged

    def get(name: str, default: str | None = None) -> str | None:
        value = env.get(name)
        return value if value not in (None, "") else default

    def get_float(name: str, default: float) -> float:
        raw = get(name)
        try:
            return float(raw) if raw is not None else default
        except ValueError as error:
            raise ConfigError(f"{name} must be a number, got {raw!r}") from error

    def get_bool(name: str, default: bool) -> bool:
        raw = get(name)
        return default if raw is None else raw.lower() in {"1", "true", "yes", "on"}

    def get_path(name: str, default: Path) -> Path:
        raw = get(name)
        return Path(raw) if raw else default

    llm_model = get("LLM_MODEL", Settings.llm_model)
    rag_min = get("RAG_MIN_SCORE")
    settings = Settings(
        assistant_name=get("ASSISTANT_NAME", "Samo"),
        llm_provider=get("LLM_PROVIDER", "mock"),
        llm_base_url=get("LLM_BASE_URL"),
        llm_api_key=get("LLM_API_KEY"),
        llm_model=llm_model,
        llm_model_fast=get("LLM_MODEL_FAST", llm_model),
        llm_effort=get("LLM_EFFORT", "low"),
        llm_thinking=get("LLM_THINKING", "off"),
        llm_timeout_s=get_float("LLM_TIMEOUT_S", 30.0),
        llm_max_tokens=int(get_float("LLM_MAX_TOKENS", 1024)),
        llm_fallback_provider=get("LLM_FALLBACK_PROVIDER"),
        llm_fallback_base_url=get("LLM_FALLBACK_BASE_URL"),
        llm_fallback_api_key=get("LLM_FALLBACK_API_KEY"),
        llm_fallback_model=get("LLM_FALLBACK_MODEL"),
        asr_provider=get("ASR_PROVIDER", "mock"),
        asr_provider_uz=get("ASR_PROVIDER_UZ", "mock"),
        asr_fallback_provider=get("ASR_FALLBACK_PROVIDER"),
        asr_base_url=get("ASR_BASE_URL"),
        asr_api_key=get("ASR_API_KEY"),
        asr_model=get("ASR_MODEL", "whisper-large-v3-turbo"),
        asr_min_confidence=get_float("ASR_MIN_CONFIDENCE", 0.45),
        tts_provider=get("TTS_PROVIDER", "mock"),
        tts_provider_uz=get("TTS_PROVIDER_UZ", "mock"),
        tts_fallback_provider=get("TTS_FALLBACK_PROVIDER"),
        tts_voice=get("TTS_VOICE", "samo"),
        tts_voice_uz=get("TTS_VOICE_UZ", "uz-UZ-SardorNeural"),
        deepgram_api_key=get("DEEPGRAM_API_KEY"),
        elevenlabs_api_key=get("ELEVENLABS_API_KEY"),
        azure_speech_key=get("AZURE_SPEECH_KEY"),
        azure_speech_region=get("AZURE_SPEECH_REGION"),
        places_provider=get("PLACES_PROVIDER", "mock"),
        samo_api_url=get("SAMO_API_URL"),
        places_fixture=get_path("PLACES_FIXTURE", Settings.places_fixture),
        partners_file=get_path("PARTNERS_FILE", Settings.partners_file),
        routing_provider=get("ROUTING_PROVIDER", "mock"),
        osrm_walking_url=get("OSRM_WALKING_URL"),
        osrm_driving_url=get("OSRM_DRIVING_URL"),
        osrm_walking_profile=get("OSRM_WALKING_PROFILE", "foot"),
        osrm_driving_profile=get("OSRM_DRIVING_PROFILE", "driving"),
        knowledge_dir=get_path("KNOWLEDGE_DIR", Settings.knowledge_dir),
        embedding_model=get("EMBEDDING_MODEL", "hashing"),
        rag_min_score=float(rag_min) if rag_min else None,
        kb_require_verified=get_bool("KB_REQUIRE_VERIFIED", False),
        usd_to_uzs=get_float("USD_TO_UZS", 12_500.0),
        max_input_chars=int(get_float("MAX_INPUT_CHARS", 1000)),
        price_llm_input_per_m=get_float("PRICE_LLM_INPUT_PER_M", 0.10),
        price_llm_output_per_m=get_float("PRICE_LLM_OUTPUT_PER_M", 0.50),
        price_llm_cache_read_per_m=get_float("PRICE_LLM_CACHE_READ_PER_M", 0.01),
        price_asr_per_minute=get_float("PRICE_ASR_PER_MINUTE", 0.0043),
        price_tts_per_1k_chars=get_float("PRICE_TTS_PER_1K_CHARS", 0.05),
    )
    validate(settings)
    return settings


def validate(settings: Settings) -> None:
    """Fail fast with a clear message when a selected provider is unusable."""
    problems: list[str] = []
    for attr, allowed in _PROVIDERS.items():
        value = getattr(settings, attr)
        if value not in allowed:
            problems.append(f"{attr.upper()}={value!r} is not one of {sorted(allowed)}")

    def need(condition: bool, message: str) -> None:
        if not condition:
            problems.append(message)

    for provider, base_url, key, label in (
        (settings.llm_provider, settings.llm_base_url, settings.llm_api_key, "LLM"),
        (
            settings.llm_fallback_provider,
            settings.llm_fallback_base_url,
            settings.llm_fallback_api_key,
            "LLM_FALLBACK",
        ),
    ):
        if provider == "anthropic":
            need(bool(key), f"{label}_PROVIDER=anthropic needs {label}_API_KEY")
        if provider == "openai_compat":
            need(bool(base_url), f"{label}_PROVIDER=openai_compat needs {label}_BASE_URL")
    if settings.llm_fallback_provider:
        need(bool(settings.llm_fallback_model), "LLM_FALLBACK_PROVIDER needs LLM_FALLBACK_MODEL")

    asr_providers = {settings.asr_provider, settings.asr_provider_uz, settings.asr_fallback_provider}
    tts_providers = {settings.tts_provider, settings.tts_provider_uz, settings.tts_fallback_provider}
    if "deepgram" in asr_providers:
        need(bool(settings.deepgram_api_key), "ASR provider deepgram needs DEEPGRAM_API_KEY")
    if "openai_compat" in asr_providers:
        need(bool(settings.asr_base_url), "ASR provider openai_compat needs ASR_BASE_URL")
    if "azure" in asr_providers | tts_providers:
        need(
            bool(settings.azure_speech_key and settings.azure_speech_region),
            "Azure speech needs AZURE_SPEECH_KEY and AZURE_SPEECH_REGION",
        )
    if "elevenlabs" in tts_providers:
        need(bool(settings.elevenlabs_api_key), "TTS provider elevenlabs needs ELEVENLABS_API_KEY")
        need(settings.tts_voice != "samo", "TTS provider elevenlabs needs TTS_VOICE (a voice ID)")
    if settings.places_provider == "samo_backend":
        need(bool(settings.samo_api_url), "PLACES_PROVIDER=samo_backend needs SAMO_API_URL")
    if settings.routing_provider == "osrm":
        need(
            bool(settings.osrm_walking_url or settings.osrm_driving_url),
            "ROUTING_PROVIDER=osrm needs OSRM_WALKING_URL or OSRM_DRIVING_URL",
        )
    need(settings.usd_to_uzs > 0, "USD_TO_UZS must be positive")
    if problems:
        raise ConfigError("Invalid Samo AI configuration:\n  - " + "\n  - ".join(problems))
