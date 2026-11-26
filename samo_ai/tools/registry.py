"""All tools in one place: JSON schemas for the LLM, typed arguments, and handlers.

A handler returns a compact `result` for the LLM plus any events for the app (place cards,
map actions, itinerary options). Errors never raise into the chat loop: they come back to
the model as {"error": "..."}.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel, Field, ValidationError

from samo_ai.config import Settings
from samo_ai.contract import ItineraryOption, ItineraryOptionsEvent, MapActionEvent, PlaceCard, UserContext
from samo_ai.knowledge.rag import KnowledgeBase
from samo_ai.llm.client import ToolCall
from samo_ai.tools import partners as partner_tools
from samo_ai.tools.itinerary import ItineraryPlanner
from samo_ai.tools.places import MockPlaceSource, Place, PlaceSource, SamoBackendPlaceSource, compact, to_card
from samo_ai.tools.prices import CsvPriceSource, PriceSource, SamoBackendPriceSource
from samo_ai.tools.routes import FallbackRouteProvider, MockRouteProvider, OSRMRouteProvider, RouteError, RouteProvider
from samo_ai.tools.story import nearby_story
from samo_ai.voice.cache import Cache, InMemoryCache, make_key

logger = logging.getLogger(__name__)
MAX_PLACES_TO_LLM = 5


@dataclass
class Deps:
    """Shared services the tools use. Built once per process."""

    settings: Settings
    places: PlaceSource
    prices: PriceSource
    partners: partner_tools.PartnerSource
    routes: RouteProvider
    kb: KnowledgeBase
    cache: Cache
    planner: ItineraryPlanner


def build_deps(settings: Settings, cache: Cache | None = None) -> Deps:
    cache = cache or InMemoryCache()
    csv_prices = CsvPriceSource(settings.prices_fixture, settings.usd_to_uzs)
    if settings.places_provider == "samo_backend":
        places: PlaceSource = SamoBackendPlaceSource(settings.samo_api_url or "", cache)
        prices: PriceSource = SamoBackendPriceSource(settings.samo_api_url or "", cache, fallback=csv_prices)
    else:
        places = MockPlaceSource(settings.places_fixture)
        prices = csv_prices
    routes: RouteProvider = MockRouteProvider()
    if settings.routing_provider == "osrm":
        routes = FallbackRouteProvider(
            OSRMRouteProvider(
                {"walking": settings.osrm_walking_url, "driving": settings.osrm_driving_url},
                {"walking": settings.osrm_walking_profile, "driving": settings.osrm_driving_profile},
                cache,
            ),
            MockRouteProvider(),
        )
    kb = KnowledgeBase.load(settings.knowledge_dir, embedding_model=settings.embedding_model,
                            min_score=settings.rag_min_score, require_verified=settings.kb_require_verified)
    return Deps(settings, places, prices, partner_tools.JsonPartnerSource(settings.partners_file), routes, kb, cache,
                ItineraryPlanner(places, routes, settings.usd_to_uzs))


@dataclass
class ToolContext:
    """Per-turn state: the guest, the language, and what earlier tools produced."""

    ctx: UserContext
    deps: Deps
    language: str
    previous_options: list[ItineraryOption] = field(default_factory=list)
    last_route: dict | None = None


@dataclass
class ToolOutcome:
    result: dict
    events: list = field(default_factory=list)
    cards: list[PlaceCard] = field(default_factory=list)
    partner_cards: list[PlaceCard] = field(default_factory=list)


# --- Arguments -------------------------------------------------------------------------------


class SearchPlacesArgs(BaseModel):
    query: str | None = Field(default=None, description="What to look for, e.g. 'plov', 'museum', 'ceramics'.")
    lat: float | None = Field(default=None, description="Search centre. Omit to use the guest's location.")
    lng: float | None = None
    radius_m: int | None = Field(default=None, ge=100, le=20000, description="Search radius in meters.")
    type: str | None = Field(default=None, description="Category: restaurant, cafe, market, museum, landmark, religious_site, park, hotel.")
    max_price_uzs: float | None = Field(default=None, ge=0, description="Highest average price in soum.")
    city: str | None = Field(default=None, description="Tashkent, Samarkand, Bukhara or Khiva.")


class FindPartnersArgs(BaseModel):
    category: str = Field(description="restaurant, cafe, market (souvenirs) or hotel.")
    lat: float | None = Field(default=None, description="Omit to use the guest's location.")
    lng: float | None = None
    max_walk_minutes: int | None = Field(default=None, ge=1, le=60)


class GetRouteArgs(BaseModel):
    origin: str = Field(description="'current_location', a place_id, a place name, or 'lat,lng'.")
    destination: str = Field(description="A place_id, a place name, or 'lat,lng'.")
    mode: Literal["walking", "driving"] = "walking"


class BuildItineraryArgs(BaseModel):
    cities: list[str] = Field(default_factory=lambda: ["Samarkand"], description="Cities in visiting order.")
    days: int = Field(ge=1, le=14)
    budget_usd: float | None = Field(default=None, ge=0, description="Total trip budget in USD, if known.")
    interests: list[str] = Field(default_factory=list, description="Things the guest likes, e.g. food, architecture.")
    excluded: list[str] = Field(default_factory=list, description="Categories the guest does not want, e.g. museum.")
    pace: Literal["relaxed", "normal", "intense"] = "normal"


class ModifyItineraryArgs(BaseModel):
    option_id: str = Field(description="The variant to change: A, B or C.")
    instruction: str = Field(description="The guest's change in their own words.")


class GetLandmarkInfoArgs(BaseModel):
    landmark: str = Field(description="Landmark name in any language or script.")
    question: str | None = Field(default=None, description="What the guest wants to know.")


class GetNearbyStoryArgs(BaseModel):
    lat: float | None = Field(default=None, description="Omit to use the guest's location.")
    lng: float | None = None
    heading: float | None = Field(default=None, ge=0, lt=360)


class ShowOnMapArgs(BaseModel):
    place_ids: list[str] = Field(default_factory=list)
    with_route: bool = Field(default=False, description="Also draw the route computed earlier in this turn.")


class LookupProductPriceArgs(BaseModel):
    query: str = Field(min_length=1, max_length=120, description="Product or item name in English, e.g. 'adras fabric', 'apples', 'americano'.")


# --- Handlers --------------------------------------------------------------------------------


def _location(args_lat: float | None, args_lng: float | None, ctx: UserContext) -> tuple[float | None, float | None]:
    if args_lat is not None and args_lng is not None:
        return args_lat, args_lng
    return ctx.lat, ctx.lng


async def _search_places(args: SearchPlacesArgs, t: ToolContext) -> ToolOutcome:
    lat, lng = _location(args.lat, args.lng, t.ctx)
    radius = args.radius_m or (3000 if lat is not None else None)
    key = make_key("search", args.model_dump(), lat, lng, t.language)
    places = t.deps.cache.get(key)
    if places is None:
        places = await t.deps.places.search(
            args.query, lat=lat, lng=lng, radius_m=radius, place_type=args.type,
            max_price_uzs=args.max_price_uzs, city=args.city, language=t.language, limit=MAX_PLACES_TO_LLM,
        )
        t.deps.cache.set(key, places, ttl_s=120)
    result = {"places": [compact(p, lat, lng) for p in places]}
    if not places:
        result["note"] = "Nothing found. Say so honestly and offer an alternative."
    return ToolOutcome(result=result, cards=[to_card(p, lat, lng) for p in places])


async def _find_partners(args: FindPartnersArgs, t: ToolContext) -> ToolOutcome:
    lat, lng = _location(args.lat, args.lng, t.ctx)
    if lat is None or lng is None:
        return ToolOutcome(result={"partners": [], "note": "Location unknown, so no partner can be suggested."})
    profile = t.ctx.profile
    max_price = t.ctx.budget_left_uzs if t.ctx.budget_left_uzs is not None else None
    found = partner_tools.find_partners(
        t.deps.partners, args.category, lat, lng, max_walk_minutes=args.max_walk_minutes,
        max_price_uzs=max_price, exclude_categories=profile.excluded_categories if profile else None,
    )
    partners = [
        {"place_id": p.place_id, "name": p.business_name, "is_partner": True, "walk_minutes": card.walk_minutes,
         "pitch_points": p.pitch(t.language)}
        for p, distance in found
        for card in [partner_tools.partner_card(p, distance)]
    ]
    result: dict = {"partners": partners}
    if partners:
        result["rule"] = "Mention at most this one partner, after the honest options, and say it is a partner."
    return ToolOutcome(result=result, partner_cards=[partner_tools.partner_card(p, d) for p, d in found])


_COORDS = re.compile(r"^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$")


async def _resolve_point(value: str, t: ToolContext) -> tuple[tuple[float, float], str] | None:
    if value.strip().lower() in {"current_location", "current location", "me", "here"}:
        return ((t.ctx.lat, t.ctx.lng), "your location") if t.ctx.has_location else None  # type: ignore[return-value]
    match = _COORDS.match(value)
    if match:
        return (float(match.group(1)), float(match.group(2))), value
    place: Place | None = await t.deps.places.get(value)
    if place is None and hasattr(t.deps.places, "find_by_name"):
        place = await t.deps.places.find_by_name(value)  # type: ignore[attr-defined]
    if place is None:
        doc_id = t.deps.kb.resolve(value)
        doc = t.deps.kb.doc(doc_id, t.language) if doc_id else None
        return ((doc.lat, doc.lng), doc.name) if doc else None
    return (place.lat, place.lng), place.name


async def _get_route(args: GetRouteArgs, t: ToolContext) -> ToolOutcome:
    origin = await _resolve_point(args.origin, t)
    destination = await _resolve_point(args.destination, t)
    if origin is None:
        return ToolOutcome(result={"error": "Origin unknown. Ask the guest where they are or to share location."})
    if destination is None:
        return ToolOutcome(result={"error": f"Could not find '{args.destination}'."})
    try:
        route = await t.deps.routes.route(origin[0], destination[0], args.mode)
    except RouteError as error:
        return ToolOutcome(result={"error": str(error)})
    result = {"from": origin[1], "to": destination[1], **route.compact()}
    t.last_route = {"geometry": route.geometry, **route.compact()}
    return ToolOutcome(result=result, events=[MapActionEvent(action="show_route", route=t.last_route)])


async def _build_itinerary(args: BuildItineraryArgs, t: ToolContext) -> ToolOutcome:
    options = await t.deps.planner.build(
        cities=args.cities, days=args.days, budget_usd=args.budget_usd, interests=args.interests,
        excluded=args.excluded, pace=args.pace, language=t.language,
    )
    if not options:
        return ToolOutcome(result={"options": [], "note": "No places with data for these cities yet."})
    t.previous_options = options
    return ToolOutcome(result={"options": [_option_summary(o) for o in options]},
                       events=[ItineraryOptionsEvent(options=options)])


def _option_summary(option: ItineraryOption) -> dict:
    return {
        "id": option.id,
        "title": option.title,
        "estimated_cost_usd": option.estimated_cost_usd,
        "days": [{"day": d.day, "city": d.city, "stops": [s.name for s in d.stops]} for d in option.days],
        "warnings": option.warnings,
    }


async def _modify_itinerary(args: ModifyItineraryArgs, t: ToolContext) -> ToolOutcome:
    option = next((o for o in t.previous_options if o.id.upper() == args.option_id.strip().upper()), None)
    if option is None:
        return ToolOutcome(result={"error": "No such itinerary option in this conversation. Build one first."})
    updated = await t.deps.planner.modify(option, args.instruction, t.language)
    t.previous_options = [updated if o.id == updated.id else o for o in t.previous_options]
    return ToolOutcome(result={"option": _option_summary(updated)},
                       events=[ItineraryOptionsEvent(options=t.previous_options)])


async def _get_landmark_info(args: GetLandmarkInfoArgs, t: ToolContext) -> ToolOutcome:
    kb = t.deps.kb
    doc_id = kb.resolve(args.landmark)
    query = f"{args.landmark} {args.question or ''}".strip()
    hits = kb.search(query, doc_id=doc_id, language=t.language, k=3)
    if not hits:
        return ToolOutcome(result={"result": "no data", "note": "The knowledge base has nothing on this. Say so."})
    doc = kb.doc(hits[0][1].doc_id, t.language)
    return ToolOutcome(result={
        "landmark": doc.name if doc else args.landmark,
        "chunks": [{"section": c.section, "text": c.text, "score": round(s, 2)} for s, c in hits],
        "sources": doc.sources if doc else [],
        "verified": doc.verified if doc else False,
    })


async def _get_nearby_story(args: GetNearbyStoryArgs, t: ToolContext) -> ToolOutcome:
    lat, lng = _location(args.lat, args.lng, t.ctx)
    if lat is None or lng is None:
        return ToolOutcome(result={"error": "Location unknown."})
    heading = args.heading if args.heading is not None else t.ctx.heading
    result = nearby_story(t.deps.kb, lat, lng, heading, t.language)
    events = []
    if "landmark_id" in result:
        doc = t.deps.kb.doc(result["landmark_id"], t.language)
        if doc:
            events.append(MapActionEvent(action="fly_to", place_ids=[doc.id], route={"center": {"lat": doc.lat, "lng": doc.lng}}))
    return ToolOutcome(result=result, events=events)


async def _show_on_map(args: ShowOnMapArgs, t: ToolContext) -> ToolOutcome:
    if args.with_route and t.last_route:
        return ToolOutcome(result={"shown": True}, events=[MapActionEvent(action="show_route", place_ids=args.place_ids, route=t.last_route)])
    return ToolOutcome(result={"shown": True}, events=[MapActionEvent(action="show_places", place_ids=args.place_ids)])


async def _lookup_product_price(args: LookupProductPriceArgs, t: ToolContext) -> ToolOutcome:
    key = make_key("product_price", args.query.strip().lower())
    items = t.deps.cache.get(key)
    if items is None:
        items = await t.deps.prices.search(args.query, limit=5)
        t.deps.cache.set(key, items, ttl_s=120)
    if not items:
        return ToolOutcome(result={"items": [], "note": "No matching product in the price catalog. Say so honestly."})
    return ToolOutcome(result={
        "items": [item.model_dump(exclude_none=True) for item in items],
        "note": "Approximate baseline local prices in Uzbekistan (USD and UZS), plus tourist-reported prices when available. Present as estimates.",
    })


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    args: type[BaseModel]
    handler: Callable[[BaseModel, ToolContext], Awaitable[ToolOutcome]]

    def schema(self) -> dict:
        return {"name": self.name, "description": self.description, "parameters": clean_schema(self.args.model_json_schema())}


TOOLS: tuple[ToolSpec, ...] = (
    ToolSpec("search_places", "Find real places in Uzbekistan (food, sights, markets, hotels). Uses the guest's location when lat/lng are omitted.", SearchPlacesArgs, _search_places),
    ToolSpec("find_partners", "Find at most one paying partner venue near the guest. Call together with search_places for food, hotels or souvenirs.", FindPartnersArgs, _find_partners),
    ToolSpec("get_route", "Walking or driving distance and time between two points, via OSRM.", GetRouteArgs, _get_route),
    ToolSpec("build_itinerary", "Build 2-3 day-by-day trip variants within Uzbekistan from real places.", BuildItineraryArgs, _build_itinerary),
    ToolSpec("modify_itinerary", "Change one itinerary variant from the guest's spoken instruction.", ModifyItineraryArgs, _modify_itinerary),
    ToolSpec("get_landmark_info", "Verified facts about a landmark from the knowledge base.", GetLandmarkInfoArgs, _get_landmark_info),
    ToolSpec("get_nearby_story", "Audio-guide story of the closest monument and which side it is on.", GetNearbyStoryArgs, _get_nearby_story),
    ToolSpec("show_on_map", "Show places (and optionally the last route) on the guest's map.", ShowOnMapArgs, _show_on_map),
    ToolSpec("lookup_product_price", "Look up approximate local prices in Uzbekistan (USD and UZS) for groceries, drinks, coffee, or goods.", LookupProductPriceArgs, _lookup_product_price),
)


def clean_schema(schema: dict) -> dict:
    """Drop titles and `null` branches so the schema costs fewer tokens and suits every provider."""
    if isinstance(schema, dict):
        schema = {k: clean_schema(v) for k, v in schema.items() if k != "title"}
        any_of = schema.get("anyOf")
        if isinstance(any_of, list):
            non_null = [option for option in any_of if option != {"type": "null"}]
            if len(non_null) == 1:
                schema.pop("anyOf")
                schema.update(non_null[0])
        if schema.get("default", "missing") is None:
            schema.pop("default")
        return schema
    if isinstance(schema, list):
        return [clean_schema(item) for item in schema]
    return schema


class ToolRegistry:
    def __init__(self, tools: tuple[ToolSpec, ...] = TOOLS) -> None:
        self._tools = {tool.name: tool for tool in tools}

    def schemas(self) -> list[dict]:
        return [tool.schema() for tool in self._tools.values()]

    async def run(self, call: ToolCall, t: ToolContext) -> ToolOutcome:
        tool = self._tools.get(call.name)
        if tool is None:
            return ToolOutcome(result={"error": f"Unknown tool {call.name}."})
        try:
            args = tool.args.model_validate(call.arguments)
        except ValidationError as error:
            return ToolOutcome(result={"error": f"Invalid arguments: {error.errors(include_url=False)[:3]}"})
        try:
            return await tool.handler(args, t)
        except Exception as error:  # tools must never break the chat loop
            logger.exception("tool %s failed", call.name)
            return ToolOutcome(result={"error": f"{call.name} failed: {type(error).__name__}"})


def result_json(outcome: ToolOutcome) -> str:
    return json.dumps(outcome.result, ensure_ascii=False, default=str)
