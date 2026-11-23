"""An offline stand-in for the LLM, so the CLI and tests run with no key and no network.

It imitates the real model's behaviour with keyword rules: it picks tools, then writes a short
answer from the tool results, starting with the emotion line. It is not smart; it exists to
exercise every code path deterministically.
"""

from __future__ import annotations

import json
import re
from collections.abc import AsyncIterator

from samo_ai.llm.client import JsonResult, LLMEvent, StreamEnd, TextChunk, ToolCall
from samo_ai.nlp.bearing import direction_phrase
from samo_ai.nlp.normalize import find_cities, normalize_apostrophes, parse_budget_usd, parse_days
from samo_ai.nlp.router import categories_in, is_food_request, is_small_talk, split_preferences

_LANDMARKS = (
    "registan", "registon", "регистан", "регистон", "gur-e-amir", "gur-emir", "gur emir",
    "go'ri amir", "гур-эмир", "shah-i-zinda", "shohizinda", "шахи-зинда", "bibi-khanym",
    "bibixonim", "биби-ханым", "ulugh beg", "ulug'bek", "улугбек", "chorsu", "чорсу",
    "amir timur square", "eiffel tower", "colosseum",
)
_FOREIGN = ("paris", "france", "turkey", "istanbul", "kazakhstan", "almaty", "dubai", "london",
            "париж", "турци", "казахстан", "алматы", "дубай", "лондон", "rome", "bishkek")
_EMERGENCY = ("emergency", "help!", "hurt", "injured", "ambulance", "police", "fire!", "tez yordam",
              "militsiya", "помогите", "скорая", "полиция", "пожар")
_PLAN_WORDS = ("plan", "itinerary", "trip", "reja", "sayohat", "план", "маршрут", "поездк", "program")
_MODIFY_WORDS = ("swap", "instead", "replace", "change", "o'rniga", "almashtir", "вместо", "замени",
                 "поменяй", "variant", "option a", "option b", "option c", "keep")
_ROUTE_WORDS = ("how do i get", "how to get", "route", "walk to", "directions", "get to", "drive to",
                "qanday boraman", "qanday borsam", "yo'l", "как добраться", "как дойти", "как пройти", "дорога")
_STORY_WORDS = ("story", "what is this", "what am i looking", "around me", "nearby monument",
                "hikoya", "bu nima", "что это", "расскажи о том", "audio guide")

_TEXT = {
    "en": {
        "hello": "Hi! I'm {name}. Ask me about places, food, plans or landmarks in Uzbekistan.",
        "help": "I can find food and places, plan your days, tell stories about monuments, or translate at the bazaar. What would you like?",
        "foreign": "I only plan trips inside Uzbekistan. Shall we look at Samarkand or Bukhara instead?",
        "emergency": "Call 103 for an ambulance, 102 for the police, or 101 for fire. Stay where you are and tell me what happened.",
        "places": "Near you I found {names}.",
        "no_places": "I couldn't find a matching place nearby. Want me to search a wider area?",
        "partner": "If you don't mind a {minutes}-minute walk, our partner {partner} {pitch}.",
        "landmark": "{name}. {fact}",
        "no_data": "I don't have verified information about that yet, sorry.",
        "story": "{direction}: {story}",
        "no_story": "There's no monument with a verified story right next to you.",
        "plans": "I prepared {count} plans: {titles}. The costs are estimates. Which one do you like?",
        "modified": "Done, I updated plan {option}: {title}. Costs are still estimates.",
        "route": "It's about {minutes} minutes {mode}, around {km} kilometres.",
        "route_estimate": " That's a rough estimate.",
        "error": "Sorry, I couldn't check that right now.",
        "walking": "on foot", "driving": "by car",
    },
    "ru": {
        "hello": "Привет! Я {name}. Спрашивайте про места, еду, планы и достопримечательности Узбекистана.",
        "help": "Я найду еду и места, спланирую дни, расскажу о памятниках или переведу на базаре. Что хотите?",
        "foreign": "Я планирую поездки только по Узбекистану. Может, посмотрим Самарканд или Бухару?",
        "emergency": "Звоните 103 — скорая, 102 — полиция, 101 — пожарные. Оставайтесь на месте и расскажите, что случилось.",
        "places": "Рядом с вами я нашёл: {names}.",
        "no_places": "Подходящих мест рядом не нашлось. Поискать дальше?",
        "partner": "Если не против пройти {minutes} минут, наш партнёр {partner}: {pitch}.",
        "landmark": "{name}. {fact}",
        "no_data": "Проверенной информации об этом у меня пока нет, извините.",
        "story": "{direction}: {story}",
        "no_story": "Рядом нет памятника с проверенной историей.",
        "plans": "Я подготовил {count} варианта: {titles}. Цены примерные. Какой нравится?",
        "modified": "Готово, я обновил вариант {option}: {title}. Цены по-прежнему примерные.",
        "route": "Примерно {minutes} минут {mode}, около {km} километров.",
        "route_estimate": " Это грубая оценка.",
        "error": "Извините, сейчас не получилось это проверить.",
        "walking": "пешком", "driving": "на машине",
    },
    "uz": {
        "hello": "Salom! Men {name}man. O'zbekistondagi joylar, ovqat, rejalar va obidalar haqida so'rang.",
        "help": "Ovqat va joy topaman, kunlaringizni rejalayman, obidalar haqida hikoya qilaman yoki bozorda tarjima qilaman. Nima kerak?",
        "foreign": "Men faqat O'zbekiston bo'ylab sayohat rejalayman. Samarqand yoki Buxoroni ko'ramizmi?",
        "emergency": "103 — tez yordam, 102 — politsiya, 101 — o't o'chiruvchilar. Joyingizda qoling va nima bo'lganini ayting.",
        "places": "Yaqiningizda topdim: {names}.",
        "no_places": "Yaqin atrofda mos joy topilmadi. Kengroq qidiraymi?",
        "partner": "Agar {minutes} daqiqa yurishga qarshi bo'lmasangiz, hamkorimiz {partner}: {pitch}.",
        "landmark": "{name}. {fact}",
        "no_data": "Bu haqida hozircha tasdiqlangan ma'lumotim yo'q, kechirasiz.",
        "story": "{direction}: {story}",
        "no_story": "Yoningizda tasdiqlangan hikoyali obida yo'q.",
        "plans": "{count} ta reja tayyorladim: {titles}. Narxlar taxminiy. Qaysi biri yoqadi?",
        "modified": "Tayyor, {option} rejani yangiladim: {title}. Narxlar hamon taxminiy.",
        "route": "Taxminan {minutes} daqiqa {mode}, {km} kilometr atrofida.",
        "route_estimate": " Bu taxminiy hisob.",
        "error": "Kechirasiz, hozir buni tekshira olmadim.",
        "walking": "piyoda", "driving": "mashinada",
    },
}
_PHRASES_UZ = {
    "how much is this plate?": "Bu likopcha qancha turadi, aka?",
    "how much is this plate": "Bu likopcha qancha turadi, aka?",
    "can you give a discount?": "Chegirma qilib bera olasizmi, aka?",
    "i will take two for 400,000 soum": "Ikkitasini 400,000 so'mga olaman, aka.",
    "thank you": "Rahmat, aka!",
}
_PHRASES_FROM_UZ = {
    "250 ming so'm, ikkitasini olsangiz 200 mingdan beraman": "250,000 soum, or 200,000 each if you take two.",
    "bu likopcha 250,000 so'm": "This plate is 250,000 soum.",
}


def _language(system: str) -> str:
    match = re.search(r"Reply language:\s*([a-z]{2})", system)
    lang = match.group(1) if match else "en"
    return lang if lang in _TEXT else "en"


def _first_sentences(text: str, count: int = 2) -> str:
    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    return " ".join(sentences[:count])


class MockLLM:
    """Keyword-rule imitation of the real model. See module docstring."""

    def __init__(self) -> None:
        self._counter = 0

    def _id(self) -> str:
        self._counter += 1
        return f"mock_call_{self._counter}"

    async def stream(
        self, messages: list[dict], tools: list[dict], *, system: str, model: str, max_tokens: int = 1024
    ) -> AsyncIterator[LLMEvent]:
        if system.startswith("# Samo translator"):
            text = self._translate(system, messages[-1]["content"])
            yield TextChunk(text)
            yield StreamEnd(input_tokens=len(system) // 4, output_tokens=len(text) // 4)
            return
        lang = _language(system)
        tool_names = {tool["name"] for tool in tools}
        if messages and messages[-1]["role"] == "tool":
            answer, emotion = self._answer_from_tools(messages, lang, system)
            calls: list[ToolCall] = []
        else:
            user_text = messages[-1]["content"] if messages else ""
            calls = self._choose_tools(user_text, system, tool_names) if tool_names else []
            answer, emotion = ("", "thinking") if calls else self._direct_answer(user_text, lang, system)
        if not calls:
            line = json.dumps({"emotion": emotion}) + "\n"
            for piece in re.findall(r"\S+\s*", line + answer):
                yield TextChunk(piece)
        yield StreamEnd(tool_calls=calls, stop_reason="tool_use" if calls else "end_turn",
                        input_tokens=(len(system) + sum(len(str(m.get("content", ""))) for m in messages)) // 4,
                        output_tokens=max(1, len(answer) // 4))

    def _choose_tools(self, text: str, system: str, tools: set[str]) -> list[ToolCall]:
        lowered = normalize_apostrophes(text).lower()
        calls: list[tuple[str, dict]] = []
        if any(word in lowered for word in _FOREIGN + _EMERGENCY) or is_small_talk(text):
            return []
        landmark = next((name for name in _LANDMARKS if name in lowered), None)
        wants_route = any(word in lowered for word in _ROUTE_WORDS)
        if any(re.search(rf"(?<!\w){re.escape(word)}(?!\w)", lowered) for word in _STORY_WORDS):
            calls.append(("get_nearby_story", {}))
        elif landmark and not wants_route:
            calls.append(("get_landmark_info", {"landmark": landmark, "question": text}))
        has_itinerary = "Current itinerary options:" in system and "Current itinerary options: none" not in system
        if any(word in lowered for word in _MODIFY_WORDS) and has_itinerary:
            option = re.search(r"\b(?:option|variant|plan|reja|вариант)\s+([abc])\b", lowered)
            calls.append(("modify_itinerary", {"option_id": (option.group(1) if option else "a").upper(), "instruction": text}))
        elif any(word in lowered for word in _PLAN_WORDS) or (parse_days(text) and not has_itinerary):
            likes, dislikes = split_preferences(text)
            arguments: dict = {"cities": find_cities(text) or ["Samarkand"], "days": parse_days(text) or 2,
                               "interests": likes, "excluded": dislikes, "pace": "normal"}
            budget = parse_budget_usd(text, 12_500)
            if budget:
                arguments["budget_usd"] = budget
            calls.append(("build_itinerary", arguments))
        if wants_route:
            target = re.search(r"\bto\s+(?:the\s+)?([\w' -]{3,40})", text, flags=re.IGNORECASE)
            destination = (target.group(1) if target else (landmark or "Registan")).strip(" ?.!")
            mode = "driving" if any(w in lowered for w in ("car", "taxi", "drive", "mashina", "такси")) else "walking"
            calls.append(("get_route", {"origin": "current_location", "destination": destination, "mode": mode}))
        if any(name == "modify_itinerary" for name, _ in calls):
            pass  # "more food" in a plan edit is not a request to eat now
        elif is_food_request(text) and not any(name == "build_itinerary" for name, _ in calls) or (
            is_food_request(text) and any(w in lowered for w in ("hungry", "now", "och", "голод", "hozir"))
        ):
            calls.append(("search_places", {"query": "restaurant", "type": "restaurant"}))
            calls.append(("find_partners", {"category": "restaurant"}))
        else:
            for category in categories_in(text):
                if category in {"hotel", "market"} and not calls:
                    calls.append(("search_places", {"query": category, "type": category}))
                    calls.append(("find_partners", {"category": category}))
        return [ToolCall(self._id(), name, arguments) for name, arguments in calls if name in tools]

    def _direct_answer(self, text: str, lang: str, system: str) -> tuple[str, str]:
        t = _TEXT[lang]
        lowered = normalize_apostrophes(text).lower()
        if any(word in lowered for word in _EMERGENCY):
            return t["emergency"], "thinking"
        if any(word in lowered for word in _FOREIGN):
            return t["foreign"], "skeptical"
        if is_small_talk(text):
            name = re.search(r"You are (\w+)", system)
            return t["hello"].format(name=name.group(1) if name else "Samo"), "happy"
        return t["help"], "idle"

    def _answer_from_tools(self, messages: list[dict], lang: str, system: str) -> tuple[str, str]:
        t = _TEXT[lang]
        results: list[tuple[str, dict]] = []
        for message in reversed(messages):
            if message["role"] != "tool":
                break
            try:
                results.append((message["name"], json.loads(message["content"])))
            except json.JSONDecodeError:
                results.append((message["name"], {"error": "bad result"}))
        results.reverse()
        parts: list[str] = []
        useful = False
        for name, result in results:
            if "error" in result:
                if name != "find_partners":
                    parts.append(t["error"])
                continue
            if name == "search_places":
                places = result.get("places", [])
                if places:
                    useful = True
                    parts.append(t["places"].format(names=", ".join(p["name"] for p in places[:3])))
                else:
                    parts.append(t["no_places"])
            elif name == "find_partners":
                partner = (result.get("partners") or [None])[0]
                if partner:
                    pitch = (partner.get("pitch_points") or [""])[0]
                    parts.append(t["partner"].format(minutes=partner.get("walk_minutes", 10), partner=partner["name"], pitch=pitch))
            elif name == "get_landmark_info":
                chunks = result.get("chunks", [])
                if chunks:
                    useful = True
                    parts.append(t["landmark"].format(name=result.get("landmark", ""), fact=_first_sentences(chunks[0]["text"])))
                else:
                    parts.append(t["no_data"])
            elif name == "get_nearby_story":
                if result.get("story"):
                    useful = True
                    direction = direction_phrase(result["side"], lang)
                    parts.append(t["story"].format(direction=direction[:1].upper() + direction[1:], story=_first_sentences(result["story"])))
                else:
                    parts.append(t["no_story"])
            elif name == "build_itinerary":
                options = result.get("options", [])
                useful = bool(options)
                parts.append(t["plans"].format(count=len(options), titles="; ".join(o["title"] for o in options)))
            elif name == "modify_itinerary":
                option = result.get("option") or {}
                useful = bool(option)
                parts.append(t["modified"].format(option=option.get("id", "A"), title=option.get("title", "")))
            elif name == "get_route":
                useful = True
                text = t["route"].format(minutes=result["duration_min"], mode=t[result.get("mode", "walking")], km=result["distance_km"])
                parts.append(text + (t["route_estimate"] if result.get("estimate") else ""))
        return " ".join(parts) or t["help"], "happy" if useful else "skeptical"

    def _translate(self, system: str, text: str) -> str:
        to_uzbek = "Target language: uz" in system
        key = normalize_apostrophes(text).strip().lower()
        if to_uzbek:
            return _PHRASES_UZ.get(key, f"[uz] {text}")
        match = re.search(r"Target language: (\w+)", system)
        target_code = match.group(1) if match else "en"
        return _PHRASES_FROM_UZ.get(key, f"[{target_code}] {text}")

    async def complete_json(self, *, system: str, user: str, schema: dict, model: str) -> JsonResult:
        likes, dislikes = split_preferences(user)
        origin = re.search(
            r"(?:i'?m from|i am from|we are from|we're from|from)\s+([A-Z][\w-]+(?:\s[A-Z][\w-]+)?)"
            r"|([A-ZА-Я][\w'-]+)dan\s+keldim|из\s+([А-Я][\w-]+)",
            user,
        )
        country = next((group for group in origin.groups() if group), None) if origin else None
        data = {
            "origin_country": country,
            "stay_days_phrase": user if parse_days(user) else None,
            "budget_phrase": user if parse_budget_usd(user, 12_500) else None,
            "cities": find_cities(user),
            "favorite_tags": likes,
            "excluded_categories": dislikes,
        }
        return JsonResult(data, len(user) // 4, 40)
