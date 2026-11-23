"""Budget-aware itinerary building and spoken edits, done in code from real place data.

`build_itinerary` returns 2–3 variants with different characters. Stops come only from the
place source; leg times come from the route provider (OSRM or a labelled estimate).
`modify_itinerary` applies an instruction such as "no museums, more food" or "swap the
gallery for a market" to one variant.
"""

from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass

from samo_ai.contract import ItineraryDay, ItineraryOption, ItineraryStop
from samo_ai.nlp.bearing import haversine_m
from samo_ai.nlp.normalize import canonical_city, normalize_apostrophes
from samo_ai.nlp.router import categories_in, split_preferences
from samo_ai.tools.places import CITY_CENTERS, Place, PlaceSource
from samo_ai.tools.routes import RouteProvider

FOOD = {"restaurant", "cafe"}
WALK_LIMIT_M = 2500  # longer legs are planned by car
TAXI_UZS_PER_KM = 3000  # rough city taxi estimate, labelled as an estimate
MAX_WALK_KM_PER_DAY = 12
STOPS_PER_DAY = {"relaxed": 3, "normal": 4, "intense": 5}


@dataclass(frozen=True)
class Theme:
    key: str
    weights: dict[str, float]
    max_food_per_day: int
    stop_delta: int
    titles: dict[str, str]


THEMES = (
    Theme("classic", {"landmark": 3, "religious_site": 3, "museum": 2, "market": 1, "park": 0.5}, 1, 0,
          {"en": "Classic architecture", "ru": "Классическая архитектура", "uz": "Klassik me'morchilik"}),
    Theme("food_bazaars", {"restaurant": 3, "cafe": 3, "market": 3, "landmark": 1, "religious_site": 0.5}, 2, 0,
          {"en": "Food and bazaars", "ru": "Еда и базары", "uz": "Taomlar va bozorlar"}),
    Theme("relaxed_mix", {"park": 3, "landmark": 2, "cafe": 2, "market": 1.5, "religious_site": 1, "museum": 1}, 1, -1,
          {"en": "Relaxed mix", "ru": "Спокойный микс", "uz": "Sokin aralash"}),
)
_WARNINGS = {
    "en": {"budget": "Estimated cost is about ${over} over your budget.",
           "walk": "Day {day} has about {km} km of walking.",
           "few": "Only a few places with data in {city} so far.",
           "hours": "Opening hours are not confirmed for every stop; check before you go.",
           "intercity": "Moving between cities takes several hours; check train or flight times.",
           "estimate": "Costs and travel times are estimates."},
    "ru": {"budget": "Примерная стоимость выше бюджета примерно на ${over}.",
           "walk": "В день {day} около {km} км пешком.",
           "few": "Пока мало мест с данными в городе {city}.",
           "hours": "Часы работы подтверждены не для всех мест; уточните заранее.",
           "intercity": "Переезд между городами занимает несколько часов; уточните расписание поездов или рейсов.",
           "estimate": "Цены и время в пути примерные."},
    "uz": {"budget": "Taxminiy narx byudjetingizdan taxminan ${over} ga oshadi.",
           "walk": "{day}-kunda taxminan {km} km piyoda yuriladi.",
           "few": "{city} bo'yicha hozircha ma'lumotli joylar kam.",
           "hours": "Hamma joylarning ish vaqti tasdiqlanmagan; borishdan oldin tekshiring.",
           "intercity": "Shaharlar orasida yo'l bir necha soat oladi; poyezd yoki reys vaqtini tekshiring.",
           "estimate": "Narxlar va yo'l vaqti taxminiy."},
}


def _text(table: dict[str, dict[str, str]] | dict[str, str], language: str):
    return table.get(language) or table["en"]


def _expand_excluded(excluded: list[str]) -> set[str]:
    result = set()
    for item in excluded:
        categories = categories_in(item) or [item.lower()]
        result.update(categories)
        if "museum" in categories:
            result.add("gallery")
        if "restaurant" in categories:
            result.add("cafe")
    return result


def _allocate_days(cities: list[str], days: int) -> list[str]:
    """['Samarkand', 'Bukhara'], 3 days → ['Samarkand', 'Samarkand', 'Bukhara']."""
    cities = cities[:days] or ["Samarkand"]
    per_city, extra = divmod(days, len(cities))
    plan: list[str] = []
    for index, city in enumerate(cities):
        plan.extend([city] * (per_city + (1 if index < extra else 0)))
    return plan


def _order_by_geography(stops: list[Place], start: tuple[float, float]) -> list[Place]:
    """Nearest-neighbour ordering from the city centre."""
    remaining = list(stops)
    ordered: list[Place] = []
    position = start
    while remaining:
        nearest = min(remaining, key=lambda p: haversine_m(position[0], position[1], p.lat, p.lng))
        ordered.append(nearest)
        remaining.remove(nearest)
        position = (nearest.lat, nearest.lng)
    return ordered


def _score(place: Place, theme: Theme, interests: set[str]) -> float:
    score = theme.weights.get(place.category, 0.2)
    if place.category in interests or interests & set(place.tags):
        score += 1.5
    return score + (place.rating or 0) / 10


class ItineraryPlanner:
    def __init__(self, places: PlaceSource, routes: RouteProvider, usd_to_uzs: float) -> None:
        self.places = places
        self.routes = routes
        self.usd_to_uzs = usd_to_uzs

    async def _candidates(self, city: str, excluded: set[str]) -> list[Place]:
        places = await self.places.search(city=city, limit=200)
        return [p for p in places if p.category not in excluded and p.category != "hotel"]

    async def _legs(self, stops: list[Place]) -> list[tuple[int | None, float, float]]:
        """(travel minutes, walking km, taxi cost UZS) for each stop from the previous one."""

        async def leg(previous: Place, current: Place) -> tuple[int | None, float, float]:
            straight = haversine_m(previous.lat, previous.lng, current.lat, current.lng)
            mode = "walking" if straight <= WALK_LIMIT_M else "driving"
            if mode not in self.routes.modes():
                mode = self.routes.modes()[0] if self.routes.modes() else "walking"
            try:
                result = await self.routes.route((previous.lat, previous.lng), (current.lat, current.lng), mode)
            except Exception:  # a failed leg should not sink the whole plan
                return None, 0.0, 0.0
            km = result.distance_m / 1000
            return round(result.duration_s / 60), (km if mode == "walking" else 0.0), (km * TAXI_UZS_PER_KM if mode == "driving" else 0.0)

        legs = await asyncio.gather(*(leg(a, b) for a, b in zip(stops, stops[1:])))
        return [(None, 0.0, 0.0), *legs] if stops else []

    async def _make_day(self, day: int, city: str, stops: list[Place]) -> tuple[ItineraryDay, float]:
        center = CITY_CENTERS.get(city, (stops[0].lat, stops[0].lng) if stops else (0.0, 0.0))
        ordered = _order_by_geography(stops, center)
        legs = await self._legs(ordered)
        day_stops = []
        cost = 0.0
        walking_km = 0.0
        for place, (minutes, km, taxi) in zip(ordered, legs, strict=True):
            day_stops.append(ItineraryStop(
                place_id=place.place_id, name=place.name, category=place.category, lat=place.lat, lng=place.lng,
                visit_minutes=place.visit_minutes, travel_minutes_from_previous=minutes,
                estimated_cost_uzs=place.avg_price_uzs or 0,
            ))
            cost += (place.avg_price_uzs or 0) + taxi
            walking_km += km
        return ItineraryDay(day=day, city=city, stops=day_stops, walking_km=round(walking_km, 1)), cost

    def _warnings(self, days: list[ItineraryDay], cost_usd: float, params: dict, language: str) -> list[str]:
        text = _text(_WARNINGS, language)
        warnings = [text["estimate"]]
        budget = params.get("budget_usd")
        if budget and cost_usd > budget:
            warnings.append(text["budget"].format(over=round(cost_usd - budget)))
        for day in days:
            if day.walking_km > MAX_WALK_KM_PER_DAY:
                warnings.append(text["walk"].format(day=day.day, km=day.walking_km))
        for city in dict.fromkeys(day.city for day in days):
            if sum(len(d.stops) for d in days if d.city == city) < 2:
                warnings.append(text["few"].format(city=city))
        if len({day.city for day in days}) > 1:
            warnings.append(text["intercity"])
        warnings.append(text["hours"])
        return warnings

    async def _finalize(self, option_id: str, theme: Theme, plan: list[tuple[str, list[Place]]], params: dict, language: str) -> ItineraryOption:
        built = await asyncio.gather(*(self._make_day(i + 1, city, stops) for i, (city, stops) in enumerate(plan)))
        days = [day for day, _ in built]
        cost_usd = round(sum(cost for _, cost in built) / self.usd_to_uzs, 2)
        return ItineraryOption(
            id=option_id, title=_text(theme.titles, language), theme=theme.key, days=days,
            estimated_cost_usd=cost_usd, warnings=self._warnings(days, cost_usd, params, language), params=params,
        )

    async def build(self, *, cities: list[str], days: int, budget_usd: float | None = None, interests: list[str] | None = None,
                    excluded: list[str] | None = None, pace: str = "normal", language: str = "en") -> list[ItineraryOption]:
        """2–3 distinct variants. Excluded categories never appear."""
        cities = [canonical_city(city) or city.title() for city in cities] or ["Samarkand"]
        days = max(1, min(days, 14))
        excluded_set = _expand_excluded(excluded or [])
        interest_set = set()
        for interest in interests or []:
            interest_set.update(categories_in(interest) or [interest.lower()])
        params = {"cities": cities, "days": days, "budget_usd": budget_usd, "interests": sorted(interest_set),
                  "excluded": sorted(excluded_set), "pace": pace}
        day_cities = _allocate_days(cities, days)
        candidates = {city: await self._candidates(city, excluded_set) for city in dict.fromkeys(day_cities)}
        per_day = STOPS_PER_DAY.get(pace, 4)

        options: list[ItineraryOption] = []
        seen: set[frozenset[str]] = set()
        for letter, theme in zip("ABC", THEMES):
            used: set[str] = set()
            plan: list[tuple[str, list[Place]]] = []
            for city in day_cities:
                ranked = sorted((p for p in candidates[city] if p.place_id not in used),
                                key=lambda p: _score(p, theme, interest_set), reverse=True)
                limit = max(2, per_day + theme.stop_delta)
                chosen: list[Place] = []
                food = 0
                for place in ranked:
                    if len(chosen) >= limit:
                        break
                    if place.category in FOOD:
                        if food >= theme.max_food_per_day:
                            continue
                        food += 1
                    chosen.append(place)
                if food == 0 and not excluded_set & FOOD:
                    lunch = next((p for p in ranked if p.category in FOOD and p not in chosen), None)
                    if lunch:
                        chosen = [*chosen[: limit - 1], lunch]
                used.update(p.place_id for p in chosen)
                plan.append((city, chosen))
            signature = frozenset(p.place_id for _, stops in plan for p in stops)
            if not signature or signature in seen:
                continue
            seen.add(signature)
            options.append(await self._finalize(letter, theme, plan, params, language))
        for index, option in enumerate(options):
            option.id = "ABC"[index]
        return options

    async def modify(self, option: ItineraryOption, instruction: str, language: str = "en") -> ItineraryOption:
        """Apply 'no museums', 'more food', 'swap the gallery for a market', ... to one variant."""
        likes, dislikes = split_preferences(instruction)
        swap_from, swap_to = _parse_swap(instruction)
        removed = _expand_excluded(dislikes + swap_from)
        added = [c for c in swap_to + likes if c not in removed]
        params = dict(option.params)
        params["excluded"] = sorted(set(params.get("excluded", [])) | removed)
        theme = next((t for t in THEMES if t.key == option.theme), THEMES[0])
        excluded_now = set(params["excluded"])
        used = {stop.place_id for day in option.days for stop in day.stops}

        plan: list[tuple[str, list[Place]]] = []
        for day in option.days:
            stops = [p for p in [await self.places.get(s.place_id) for s in day.stops] if p is not None]
            kept = [p for p in stops if p.category not in removed]
            pool = [p for p in await self._candidates(day.city, excluded_now) if p.place_id not in used]
            wanted = list(added) or ([] if len(kept) == len(stops) else [None] * (len(stops) - len(kept)))
            for category in wanted:
                if category is not None:
                    matching = [p for p in pool if p.category == category or (category == "restaurant" and p.category in FOOD)]
                else:
                    matching = sorted(pool, key=lambda p: _score(p, theme, set(params.get("interests", []))), reverse=True)
                if not matching:
                    continue
                anchor = kept[-1] if kept else matching[0]
                choice = min(matching, key=lambda p: haversine_m(anchor.lat, anchor.lng, p.lat, p.lng))
                if category is not None and len(kept) >= len(stops):
                    # "more X": replace the weakest stop that is not already X.
                    replaceable = [p for p in kept if p.category != choice.category]
                    if replaceable:
                        kept.remove(min(replaceable, key=lambda p: _score(p, theme, set())))
                kept.append(choice)
                pool.remove(choice)
                used.add(choice.place_id)
            plan.append((day.city, kept))
        updated = await self._finalize(option.id, theme, plan, params, language)
        updated.title = option.title
        return updated


def _parse_swap(instruction: str) -> tuple[list[str], list[str]]:
    """'swap the gallery for a market' → (['gallery'], ['market'])."""
    text = normalize_apostrophes(instruction)
    patterns = (
        r"(?:swap|replace|change|exchange)\s+(.+?)\s+(?:for|with|to|into)\s+(.+)",
        r"(.+?)\s+o'rniga\s+(.+)",
        r"(?:вместо)\s+(.+?)\s+(?:—|-|,)?\s*(.+)",
        r"(?:замени(?:те)?|поменяй(?:те)?)\s+(.+?)\s+на\s+(.+)",
    )
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match:
            return categories_in(match.group(1)), categories_in(match.group(2))
    return [], []
