"""Onboarding by conversation: greet, learn the trip from free speech, then offer plans.

The greeting is a fixed text (cached as audio). The LLM extracts phrases with a strict JSON
schema; numbers, currencies and days are converted by `nlp/normalize.py`, never by the LLM.
At most two follow-up rounds, then defaults.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from typing import TYPE_CHECKING

from pydantic import BaseModel, Field

from samo_ai.chat import texts
from samo_ai.contract import Event, Profile, ProfileEvent, TextDeltaEvent, UserContext
from samo_ai.llm.client import LLMError, ToolCall
from samo_ai.nlp.normalize import find_cities, parse_budget_usd, parse_days
from samo_ai.nlp.router import categories_in, is_small_talk, split_preferences
from samo_ai.tools.registry import ToolContext, result_json

if TYPE_CHECKING:
    from samo_ai.chat.engine import SamoEngine, Turn

logger = logging.getLogger(__name__)
ASKED_FIELDS = ("origin_country", "stay_days", "budget_usd", "favorite_tags")
NEEDED_TO_PLAN = ("stay_days", "budget_usd")
MAX_FOLLOW_UPS = 2
DEFAULT_DAYS = 2
DEFAULT_CITIES = ["Samarkand"]


class ExtractedProfile(BaseModel):
    """What the LLM returns. Phrases are copied as spoken and converted in code."""

    origin_country: str | None = None
    stay_days_phrase: str | None = None
    budget_phrase: str | None = None
    cities: list[str] = Field(default_factory=list)
    favorite_tags: list[str] = Field(default_factory=list)
    excluded_categories: list[str] = Field(default_factory=list)


PROFILE_SCHEMA = {
    "type": "object",
    "properties": {
        "origin_country": {"type": ["string", "null"]},
        "stay_days_phrase": {"type": ["string", "null"]},
        "budget_phrase": {"type": ["string", "null"]},
        "cities": {"type": "array", "items": {"type": "string"}},
        "favorite_tags": {"type": "array", "items": {"type": "string"}},
        "excluded_categories": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["origin_country", "stay_days_phrase", "budget_phrase", "cities", "favorite_tags", "excluded_categories"],
    "additionalProperties": False,
}


def _category_codes(words: list[str]) -> list[str]:
    codes: list[str] = []
    for word in words:
        for code in categories_in(word) or [word.strip().lower()]:
            if code and code not in codes:
                codes.append(code)
    return codes


async def extract_profile(engine: SamoEngine, turn: Turn, text: str, prior: Profile | None) -> Profile:
    """Merge what the guest just said into the profile they already have."""
    settings = engine.settings
    days = parse_days(text)
    budget = parse_budget_usd(text, settings.usd_to_uzs)
    cities = find_cities(text)
    likes, dislikes = split_preferences(text)
    origin = None
    try:
        result = await engine.llm.complete_json(
            system=texts.load_prompt("profile.md"), user=text, schema=PROFILE_SCHEMA, model=settings.llm_model_fast
        )
        turn.usage.input_tokens += result.input_tokens
        turn.usage.output_tokens += result.output_tokens
        extracted = ExtractedProfile.model_validate(result.data)
        origin = extracted.origin_country
        if days is None and extracted.stay_days_phrase:
            days = parse_days(extracted.stay_days_phrase)
        if budget is None and extracted.budget_phrase:
            budget = parse_budget_usd(extracted.budget_phrase, settings.usd_to_uzs) or parse_budget_usd(
                f"budget {extracted.budget_phrase}", settings.usd_to_uzs
            )
        cities += [c for c in find_cities(" ".join(extracted.cities)) if c not in cities]
        likes += [tag.lower() for tag in extracted.favorite_tags if tag.lower() not in likes]
        dislikes += [c for c in _category_codes(extracted.excluded_categories) if c not in dislikes]
    except (LLMError, ValueError) as error:
        logger.warning("profile extraction fell back to rules: %s", error)

    prior = prior or Profile()
    return Profile(
        origin_country=origin or prior.origin_country,
        stay_days=days if days and 1 <= days <= 60 else prior.stay_days,
        budget_usd=budget if budget is not None else prior.budget_usd,
        cities=list(dict.fromkeys(prior.cities + cities)),
        favorite_tags=list(dict.fromkeys(prior.favorite_tags + [t for t in likes if t not in dislikes])),
        excluded_categories=list(dict.fromkeys(prior.excluded_categories + dislikes)),
    )


def missing_fields(profile: Profile) -> list[str]:
    return [field for field in ASKED_FIELDS if not getattr(profile, field)]


async def run_onboarding(engine: SamoEngine, turn: Turn, text: str, ctx: UserContext, history: list[dict]) -> AsyncIterator[Event]:
    lang = turn.language
    assistant_turns = sum(1 for item in history if item.get("role") == "assistant")
    if assistant_turns == 0:
        if event := turn.mascot.update(emotion="happy"):
            yield event
        greeting = texts.message("greeting", lang, name=engine.settings.assistant_name)
        yield TextDeltaEvent(text=greeting)
        if not text.strip() or is_small_talk(text):
            return
        yield TextDeltaEvent(text=" ")
        if event := turn.mascot.update(emotion="thinking"):
            yield event

    profile = await extract_profile(engine, turn, text, ctx.profile)
    turn.profile = profile
    missing = missing_fields(profile)
    yield ProfileEvent(fields=profile.model_dump(exclude_defaults=True), missing=missing)

    blocking = [field for field in NEEDED_TO_PLAN if field in missing]
    follow_ups_done = max(0, assistant_turns - 1)
    if blocking and follow_ups_done < MAX_FOLLOW_UPS:
        if event := turn.mascot.update(emotion="idle"):
            yield event
        question = " ".join(texts.follow_up(field, lang) for field in blocking)
        yield TextDeltaEvent(text=question)
        return

    call = ToolCall(id="onboarding_plan", name="build_itinerary", arguments={
        "cities": profile.cities or DEFAULT_CITIES,
        "days": profile.stay_days or DEFAULT_DAYS,
        "budget_usd": profile.budget_usd,
        "interests": profile.favorite_tags,
        "excluded": profile.excluded_categories,
    })
    if event := turn.mascot.update(emotion="thinking", outfit="scholar"):
        yield event
    turn.trace_tool(call.name)
    tool_ctx = ToolContext(ctx=ctx.model_copy(update={"profile": profile}), deps=engine.deps, language=lang)
    outcome = await engine.registry.run(call, tool_ctx)
    turn.tool_results.append(result_json(outcome))
    turn.tool_succeeded = "error" not in outcome.result
    for event in outcome.events:
        yield event
    options = outcome.result.get("options", [])
    turn.previous_options = tool_ctx.previous_options
    if options:
        summary = texts.message("plans_ready", lang, count=len(options), titles="; ".join(o["title"] for o in options))
        emotion = "happy"
    else:
        summary = texts.message("no_plans", lang)
        emotion = "skeptical"
    if event := turn.mascot.update(emotion=emotion):
        yield event
    yield TextDeltaEvent(text=summary)
