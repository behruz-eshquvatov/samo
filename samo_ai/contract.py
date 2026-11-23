"""The public contract between the AI core and the backend.

The backend depends only on this file: `UserContext` goes in, `Event` objects come out.
Every event serializes to one JSON object with a `type` field (`event.model_dump_json()`).
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

Mode = Literal["assistant", "onboarding", "translator"]
TimeOfDay = Literal["day", "night"]
Emotion = Literal["idle", "happy", "thinking", "skeptical"]
Outfit = Literal["doppi", "scholar", "merchant", "chef"]
ErrorCode = Literal[
    "asr_empty",
    "provider_down",
    "timeout",
    "input_too_long",
    "empty_input",
    "refused",
    "internal",
]


class Profile(BaseModel):
    """What the core knows about the guest's trip preferences."""

    origin_country: str | None = None
    stay_days: int | None = Field(default=None, ge=1, le=60)
    budget_usd: float | None = Field(default=None, ge=0)
    excluded_categories: list[str] = Field(default_factory=list)
    favorite_tags: list[str] = Field(default_factory=list)
    cities: list[str] = Field(default_factory=list)


class UserContext(BaseModel):
    """Everything the core knows about the guest. The caller passes it in on every turn."""

    session_id: str
    language: str = "en"
    mode: Mode = "assistant"
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    heading: float | None = Field(default=None, ge=0, lt=360)
    local_hour: int = Field(default=12, ge=0, le=23)
    profile: Profile | None = None
    trip_id: str | None = None
    budget_left_uzs: float | None = None

    @property
    def has_location(self) -> bool:
        return self.lat is not None and self.lng is not None


class MascotEvent(BaseModel):
    type: Literal["mascot"] = "mascot"
    time_of_day: TimeOfDay
    emotion: Emotion
    outfit: Outfit


class TextDeltaEvent(BaseModel):
    type: Literal["text_delta"] = "text_delta"
    text: str


class PlaceCard(BaseModel):
    place_id: str
    name: str
    address: str | None = None
    lat: float
    lng: float
    rating: float | None = None
    open_now: bool | None = None
    price_hint: str | None = None
    walk_minutes: int | None = None
    sponsored: bool = False


class PlacesEvent(BaseModel):
    type: Literal["places"] = "places"
    items: list[PlaceCard]


class MapActionEvent(BaseModel):
    type: Literal["map_action"] = "map_action"
    action: Literal["show_places", "show_route", "fly_to"]
    place_ids: list[str] = Field(default_factory=list)
    route: dict | None = None
    partner_highlight_id: str | None = None


class ItineraryStop(BaseModel):
    place_id: str
    name: str
    category: str
    lat: float
    lng: float
    visit_minutes: int
    travel_minutes_from_previous: int | None = None
    estimated_cost_uzs: float = 0


class ItineraryDay(BaseModel):
    day: int
    city: str
    stops: list[ItineraryStop]
    walking_km: float = 0


class ItineraryOption(BaseModel):
    id: str
    title: str
    theme: str
    days: list[ItineraryDay]
    estimated_cost_usd: float
    warnings: list[str] = Field(default_factory=list)
    params: dict = Field(default_factory=dict)


class ItineraryOptionsEvent(BaseModel):
    type: Literal["itinerary_options"] = "itinerary_options"
    options: list[ItineraryOption]


class ProfileEvent(BaseModel):
    type: Literal["profile"] = "profile"
    fields: dict
    missing: list[str]


class TranslationEvent(BaseModel):
    type: Literal["translation"] = "translation"
    source_lang: str
    target_lang: str
    source_text: str
    target_text: str
    uncertain: bool = False


class ErrorEvent(BaseModel):
    type: Literal["error"] = "error"
    code: ErrorCode
    message: str


class Usage(BaseModel):
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0
    tts_chars: int = 0
    asr_seconds: float = 0.0


class DoneEvent(BaseModel):
    type: Literal["done"] = "done"
    language: str
    usage: Usage = Field(default_factory=Usage)
    timings_ms: dict[str, float] = Field(default_factory=dict)


class TranscriptEvent(BaseModel):
    """Voice mode only: the ASR text, sent before anything else the core produces."""

    type: Literal["transcript"] = "transcript"
    text: str
    language: str
    confidence: float | None = None


class AudioEvent(BaseModel):
    """Voice mode only: one synthesized sentence. `data` is base64 in JSON."""

    model_config = ConfigDict(ser_json_bytes="base64", val_json_bytes="base64")

    type: Literal["audio"] = "audio"
    data: bytes
    lang: str
    voice: str
    text: str
    format: str = "mp3"


Event = Annotated[
    MascotEvent
    | TextDeltaEvent
    | PlacesEvent
    | MapActionEvent
    | ItineraryOptionsEvent
    | ProfileEvent
    | TranslationEvent
    | ErrorEvent
    | DoneEvent
    | TranscriptEvent
    | AudioEvent,
    Field(discriminator="type"),
]
