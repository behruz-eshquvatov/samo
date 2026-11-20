import re
from collections import Counter
from datetime import UTC, date, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Request
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from samo.core.db import Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.models import GuestSession
from samo.modules.guests.router import ReadOnlyGuest
from samo.modules.language.history import ChatTurn, owned_chat, store_turn
from samo.modules.language.orchestration import (
    find_assistant_stays,
    find_assistant_transport,
    load_assistant_trip,
    propose_assistant_revision,
)
from samo.modules.language.provider import LanguageProvider
from samo.modules.places.recommendations import RecommendationQuery, RecommendedPlace, recommend
from samo.modules.places.schemas import CategoryCode
from samo.modules.platform.catalog import DESTINATIONS_BY_ID
from samo.modules.platform.schemas import LanguageCode
from samo.modules.stays.schemas import StayResults
from samo.modules.transport.schemas import Latitude, Longitude, TransportMode, TransportResults
from samo.modules.trips.replan_schemas import ReplanProgress
from samo.modules.trips.schemas import TripBudgetSummary, TripTimeline

router = APIRouter(tags=["text services"])
GuestText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1200)]
NumericSpan = re.compile(r"[+\-−]?\d+(?:[.,\u00a0\u202f ]\d+)*")
Dish = Annotated[str, StringConstraints(pattern=r"^[a-z0-9]+(?:[-_][a-z0-9]+)*$", max_length=40)]


class TranslationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_language: LanguageCode
    target_language: LanguageCode
    text: GuestText
    context: str | None = Field(default=None, max_length=80)
    include_audio: Literal[False] = False


class ProviderTranslation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    translated_text: str = Field(min_length=1, max_length=3000, pattern=r"\S")
    uncertainty_flags: list[Literal["ambiguous_text", "ambiguous_name", "ambiguous_currency"]] = (
        Field(max_length=3)
    )


class TranslationResult(ProviderTranslation):
    original_text: str
    source_language: LanguageCode
    target_language: LanguageCode
    numeric_spans: list[str]
    requires_clarification: bool


class AssistantInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: GuestText
    language: LanguageCode = "en"
    destination_id: UUID | None = None
    trip_id: UUID | None = None
    origin_id: UUID | None = None
    travel_date: date | None = None
    lat: Latitude | None = None
    lon: Longitude | None = None
    consent_location: Literal["true"] | None = None
    save_history: bool = False
    conversation_id: UUID | None = None

    @model_validator(mode="after")
    def validate_history(self):
        if self.conversation_id is not None and not self.save_history:
            raise ValueError("Continuing a conversation requires save_history=true.")
        return self


class AssistantIntent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    intent: Literal[
        "discover_places",
        "avoid_transport",
        "delay",
        "search_transport",
        "search_stays",
        "view_trip",
        "view_budget",
        "clarify",
    ]
    category: CategoryCode | None = None
    dish: Dish | None = None
    destination_slug: Literal["tashkent", "samarkand"] | None = None
    excluded_mode: TransportMode | None = None
    delay_minutes: int | None = Field(default=None, ge=1, le=1440)
    affected_date: date | None = None
    origin_slug: Literal["tashkent", "samarkand"] | None = None
    requested_mode: TransportMode | None = None


class PlaceAction(BaseModel):
    type: Literal["open_place"] = "open_place"
    place_id: UUID


class ReviewReplanAction(BaseModel):
    type: Literal["review_replan"] = "review_replan"
    trip_id: UUID
    replan_id: UUID
    poll_url: str


class TransportAction(BaseModel):
    type: Literal["show_transport_options"] = "show_transport_options"
    option_ids: list[UUID]


class StayAction(BaseModel):
    type: Literal["show_stays"] = "show_stays"
    stay_ids: list[UUID]


class TripAction(BaseModel):
    type: Literal["open_trip", "open_budget"]
    trip_id: UUID


AssistantAction = Annotated[
    PlaceAction | ReviewReplanAction | TransportAction | StayAction | TripAction,
    Field(discriminator="type"),
]


class AssistantResult(BaseModel):
    conversation_id: UUID | None = None
    text: str
    places: list[RecommendedPlace] = Field(default_factory=list)
    actions: list[PlaceAction] = Field(default_factory=list)
    message: str = ""
    language: LanguageCode = "en"
    ui_actions: list[AssistantAction] = Field(default_factory=list)
    requires_confirmation: bool = False
    warnings: list[str] = Field(default_factory=list)
    replan: ReplanProgress | None = None
    transport: TransportResults | None = None
    stays: StayResults | None = None
    trip: TripTimeline | None = None
    budget: TripBudgetSummary | None = None


REPLIES = {
    "en": (
        "Here are places from the Samo catalog.",
        "I found no matching places in the catalog.",
        "Tell me which city or what type of place you are looking for.",
    ),
    "ru": (
        "Вот места из каталога Samo.",
        "В каталоге нет подходящих мест.",
        "Уточните город или тип места, которое вы ищете.",
    ),
    "uz": (
        "Samo katalogidagi joylar.",
        "Katalogda mos joylar topilmadi.",
        "Qaysi shahar yoki qanday joyni qidirayotganingizni ayting.",
    ),
}


@router.post("/translations/turns", responses=problem_responses(401, 429, 502, 503))
async def translate(
    payload: TranslationInput, request: Request, _guest: ReadOnlyGuest
) -> TranslationResult:
    spans = NumericSpan.findall(payload.text)
    if payload.source_language == payload.target_language:
        result = ProviderTranslation(translated_text=payload.text, uncertainty_flags=[])
    else:
        provider: LanguageProvider = request.app.state.language_provider
        result = await provider.complete(
            "Translate text literally into target_language. Preserve every numeric span exactly, "
            "including amounts and decimals. Preserve the currency's meaning without converting "
            "amounts. Flag unclear names, currencies, or wording. "
            "Return plain text in translated_text.",
            payload.model_dump(exclude={"include_audio"}),
            ProviderTranslation,
        )
        if Counter(NumericSpan.findall(result.translated_text)) != Counter(spans):
            raise ApiError(
                502, "translation_numeric_mismatch", "The translation altered numeric values."
            )
    return TranslationResult(
        **result.model_dump(),
        original_text=payload.text,
        source_language=payload.source_language,
        target_language=payload.target_language,
        numeric_spans=spans,
        requires_clarification=bool(result.uncertainty_flags),
    )


@router.post("/assistant/messages", responses=problem_responses(401, 404, 409, 429, 502, 503))
async def assistant_turn(
    payload: AssistantInput, request: Request, db: Database, guest: ReadOnlyGuest
) -> AssistantResult:
    if payload.conversation_id is not None:
        await owned_chat(db, guest.id, payload.conversation_id)
        await db.rollback()
    result = await answer_assistant(payload, request, db, guest)
    if payload.save_history:
        await db.rollback()
        async with db.begin():
            result.conversation_id = await store_turn(
                db,
                guest.id,
                payload.conversation_id,
                ChatTurn(
                    user_text=payload.text,
                    assistant_text=result.text,
                    language=payload.language,
                    created_at=datetime.now(UTC),
                ),
            )
    return result


async def answer_assistant(
    payload: AssistantInput, request: Request, db: Database, guest: GuestSession
) -> AssistantResult:
    provider: LanguageProvider = request.app.state.language_provider
    match_reply, empty_reply, clarify_reply = REPLIES[payload.language]
    location = (
        {"lat": payload.lat, "lon": payload.lon, "consent_location": payload.consent_location}
        if payload.lat is not None or payload.lon is not None
        else {}
    )
    # Validate coordinates locally. The model receives no session or location information.
    try:
        RecommendationQuery(**location)
    except ValueError as error:
        raise ApiError(
            422, "location_consent_required", "Share both coordinates with consent."
        ) from error
    if payload.destination_id is not None and payload.destination_id not in DESTINATIONS_BY_ID:
        raise ApiError(404, "destination_not_found", "The destination was not found.")
    try:
        intent = await provider.complete(
            "Choose one supported intent: discover_places, avoid_transport, delay, "
            "search_transport, search_stays, view_trip, view_budget, or clarify. "
            "Use avoid_transport for one explicitly excluded mode. Extract a delay only when "
            "the user supplied its duration. Use affected_date for explicit calendar dates in "
            "delay and search_transport requests. Extract cities and mode only if specified. "
            "Use clarify for ambiguity or unsupported requests. Never invent travel facts.",
            {"text": payload.text, "language": payload.language},
            AssistantIntent,
        )
    except ApiError as error:
        if error.status_code not in {429, 502, 503}:
            raise
        fallback = {
            "en": "The assistant is unavailable. You can still search the catalog directly.",
            "ru": "Помощник временно недоступен. Поиск по каталогу работает отдельно.",
            "uz": "Yordamchi hozir ishlamayapti. Katalog orqali qidirishingiz mumkin.",
        }[payload.language]
        return AssistantResult(
            text=fallback, message=fallback, language=payload.language, warnings=[error.code]
        )
    if intent.intent == "clarify":
        return AssistantResult(text=clarify_reply, message=clarify_reply, language=payload.language)
    if intent.intent in {"avoid_transport", "delay"}:
        revision = await propose_assistant_revision(
            db,
            guest,
            payload.trip_id,
            intent.intent,
            intent.excluded_mode,
            intent.delay_minutes,
            intent.affected_date,
            request.app.state.settings.plan_request_ttl_seconds,
            intent.destination_slug,
        )
        if revision is None:
            reply = {
                "en": "Open the trip and tell me which transport to avoid or how late you are.",
                "ru": "Откройте поездку. Укажите, какой транспорт исключить или на сколько "
                "вы опаздываете.",
                "uz": "Safarni oching. Transport turi yoki kechikish vaqtini ayting.",
            }[payload.language]
            return AssistantResult(text=reply, message=reply, language=payload.language)
        reply = {
            "en": "I requested a proposed change. Review it before confirming.",
            "ru": "Я запросил новый вариант. Просмотрите его перед подтверждением.",
            "uz": "O‘zgartirish taklifini so‘radim. Tasdiqlashdan oldin uni ko‘rib chiqing.",
        }[payload.language]
        return AssistantResult(
            text=reply,
            message=reply,
            language=payload.language,
            replan=revision,
            requires_confirmation=True,
            ui_actions=[
                ReviewReplanAction(
                    trip_id=revision.trip_id,
                    replan_id=revision.replan_id,
                    poll_url=revision.poll_url,
                )
            ],
            warnings=revision.warnings,
        )
    destination = next(
        (item.id for item in DESTINATIONS_BY_ID.values() if item.slug == intent.destination_slug),
        payload.destination_id,
    )
    if intent.intent in {"search_transport", "search_stays", "view_trip", "view_budget"}:
        return await read_assistant_result(payload, intent, request, db, guest, destination)
    results = await recommend(
        RecommendationQuery(
            destination_id=destination,
            category=intent.category,
            dish=intent.dish,
            language=payload.language,
            limit=5,
            **location,
        ),
        db,
        guest,
    )
    reply = match_reply if results.items else empty_reply
    actions = [PlaceAction(place_id=item.place_id) for item in results.items]
    return AssistantResult(
        text=reply,
        message=reply,
        language=payload.language,
        places=results.items,
        actions=actions,
        ui_actions=actions,
    )


async def read_assistant_result(
    payload: AssistantInput,
    intent: AssistantIntent,
    request: Request,
    db: Database,
    guest: GuestSession,
    destination: UUID | None,
) -> AssistantResult:
    replies = {
        "en": ("Here is the information I found.", "Select a trip or provide the city and date."),
        "ru": ("Вот данные, которые удалось найти.", "Выберите поездку или укажите город и дату."),
        "uz": ("Mana topilgan ma’lumot.", "Safarni tanlang yoki shahar va sanani kiriting."),
    }
    found, clarify = replies[payload.language]
    result = AssistantResult(text=clarify, message=clarify, language=payload.language)
    if intent.intent == "search_transport":
        origin = next(
            (item.id for item in DESTINATIONS_BY_ID.values() if item.slug == intent.origin_slug),
            payload.origin_id,
        )
        result.transport = await find_assistant_transport(
            request.app.state.transport_provider,
            origin,
            destination,
            payload.travel_date or intent.affected_date,
            intent.requested_mode,
        )
        if result.transport is not None:
            result.ui_actions = [
                TransportAction(option_ids=[item.option_id for item in result.transport.items])
            ]
            result.warnings = result.transport.warnings
    elif intent.intent == "search_stays":
        result.stays = await find_assistant_stays(db, destination)
        if result.stays is not None:
            result.ui_actions = [StayAction(stay_ids=[item.stay_id for item in result.stays.items])]
            result.warnings = result.stays.warnings
    else:
        trip = await load_assistant_trip(
            db, guest.id, payload.trip_id, budget=intent.intent == "view_budget"
        )
        if isinstance(trip, TripBudgetSummary):
            result.budget = trip
            result.ui_actions = [TripAction(type="open_budget", trip_id=trip.trip_id)]
        elif trip is not None:
            result.trip = trip
            result.ui_actions = [TripAction(type="open_trip", trip_id=trip.trip_id)]
    if result.ui_actions:
        result.text = result.message = found
    return result
