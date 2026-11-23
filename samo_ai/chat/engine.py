"""The single entry point of the AI core.

    async def handle_message(text, ctx, history) -> AsyncIterator[Event]

The core is stateless: history, profile and trip arrive as arguments and nothing is stored.
Every turn starts with a `mascot` event and ends with exactly one `done` event.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections.abc import AsyncIterator
from dataclasses import asdict, dataclass, field

from samo_ai.chat import texts
from samo_ai.chat.mascot import MascotLineParser, MascotState, outfit_for_tools, time_of_day
from samo_ai.chat.onboarding import run_onboarding
from samo_ai.chat.translator import LLMTranslator, Translator, run_translator
from samo_ai.config import Settings, load_settings
from samo_ai.contract import (
    DoneEvent,
    ErrorEvent,
    Event,
    ItineraryOption,
    MapActionEvent,
    PlaceCard,
    PlacesEvent,
    Profile,
    TextDeltaEvent,
    Usage,
    UserContext,
)
from samo_ai.llm.client import LLMClient, LLMError, StreamEnd, TextChunk, build_llm
from samo_ai.nlp.language import detect_language
from samo_ai.nlp.router import Route, route
from samo_ai.tools.registry import Deps, ToolContext, ToolOutcome, ToolRegistry, build_deps, result_json

logger = logging.getLogger(__name__)
MAX_TOOL_ITERATIONS = 5
HISTORY_MESSAGES = 12


@dataclass
class Turn:
    """Mutable state of one turn."""

    language: str
    mascot: MascotState
    started: float = field(default_factory=time.perf_counter)
    usage: Usage = field(default_factory=Usage)
    timings_ms: dict[str, float] = field(default_factory=dict)
    spoken: list[str] = field(default_factory=list)
    partner_names: list[str] = field(default_factory=list)
    previous_options: list[ItineraryOption] = field(default_factory=list)
    profile: Profile | None = None
    tools_called: list[str] = field(default_factory=list)
    tool_results: list[str] = field(default_factory=list)
    outfits: list[str] = field(default_factory=list)
    tool_succeeded: bool = False

    def mark(self, name: str) -> None:
        self.timings_ms.setdefault(name, round((time.perf_counter() - self.started) * 1000, 1))

    def trace_tool(self, name: str) -> None:
        self.tools_called.append(name)


def options_from_history(history: list[dict]) -> list[ItineraryOption]:
    """The latest itinerary options the backend stored with an assistant turn, if any."""
    for item in reversed(history):
        raw = item.get("itinerary_options")
        if raw:
            try:
                return [ItineraryOption.model_validate(option) for option in raw]
            except ValueError:
                logger.warning("ignoring malformed itinerary_options in history")
                return []
    return []


def history_messages(history: list[dict]) -> list[dict]:
    """The last few plain user/assistant turns in the neutral LLM format."""
    messages = [
        {"role": item["role"], "content": str(item["content"])}
        for item in history
        if item.get("role") in {"user", "assistant"} and item.get("content")
    ][-HISTORY_MESSAGES:]
    while messages and messages[0]["role"] != "user":
        messages.pop(0)
    return messages


def _core_name(name: str) -> str:
    return re.sub(r"\s*\(.*?\)", "", name).strip()


class SamoEngine:
    def __init__(self, settings: Settings, llm: LLMClient, deps: Deps, *, translator: Translator | None = None,
                 registry: ToolRegistry | None = None) -> None:
        self.settings = settings
        self.llm = llm
        self.deps = deps
        self.registry = registry or ToolRegistry()
        self.translator = translator or LLMTranslator(llm, settings.llm_model_fast)

    @classmethod
    def from_settings(cls, settings: Settings | None = None) -> SamoEngine:
        settings = settings or load_settings()
        return cls(settings, build_llm(settings), build_deps(settings))

    async def handle_message(self, text: str, ctx: UserContext, history: list[dict], *,
                             trace: dict | None = None) -> AsyncIterator[Event]:
        """Process one guest message and stream events. See the module docstring."""
        text = (text or "").strip()
        language = detect_language(text, fallback=ctx.language) if text else ctx.language
        turn = Turn(language=language, mascot=MascotState(time_of_day=time_of_day(ctx.local_hour),
                                                           outfit="merchant" if ctx.mode == "translator" else "doppi"))
        turn.previous_options = options_from_history(history)
        yield self._record(turn, turn.mascot.event())
        try:
            async for event in self._dispatch(turn, text, ctx, history):
                yield self._record(turn, event)
        except LLMError as error:
            code = error.code if error.code in {"timeout", "refused"} else "provider_down"
            logger.warning("LLM error in turn %s: %s", ctx.session_id, error)
            yield self._record(turn, ErrorEvent(code=code, message=texts.error_message(code, turn.language)))
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("unexpected error in turn %s", ctx.session_id)
            yield self._record(turn, ErrorEvent(code="internal", message=texts.error_message("internal", turn.language)))
        turn.mark("total")
        if trace is not None:
            trace.update(tools=turn.tools_called, tool_results=turn.tool_results, outfits=turn.outfits,
                         timings_ms=turn.timings_ms, partners=turn.partner_names, spoken="".join(turn.spoken))
        yield DoneEvent(language=turn.language, usage=turn.usage, timings_ms=turn.timings_ms)

    def _record(self, turn: Turn, event: Event) -> Event:
        if isinstance(event, TextDeltaEvent):
            turn.mark("first_text")
            turn.spoken.append(event.text)
        elif event.type == "mascot":
            if not turn.outfits or turn.outfits[-1] != event.outfit:
                turn.outfits.append(event.outfit)
        return event

    async def _dispatch(self, turn: Turn, text: str, ctx: UserContext, history: list[dict]) -> AsyncIterator[Event]:
        if len(text) > self.settings.max_input_chars:
            yield ErrorEvent(code="input_too_long", message=texts.error_message("input_too_long", turn.language))
            return
        if not text and ctx.mode != "onboarding" and ctx.mode != "translator":
            yield ErrorEvent(code="empty_input", message=texts.error_message("empty_input", turn.language))
            return
        path: Route = route(text, ctx)
        if path.mode == "translator":
            async for event in run_translator(self, turn, path.text, ctx):
                yield event
            return
        if path.mode == "onboarding":
            async for event in run_onboarding(self, turn, path.text, ctx, history):
                yield event
            if not (path.immediate_need and turn.previous_options):
                return
            # The guest also asked for something right now ("...and I'm hungry"): answer it too.
            yield TextDeltaEvent(text=" ")
            ctx = ctx.model_copy(update={"profile": turn.profile})
            note = "Trip plans were already built and presented this turn. Answer only the guest's immediate request."
        else:
            note = ""
        model = self.settings.llm_model_fast if path.use_fast_model else self.settings.llm_model
        async for event in self._assistant(turn, path.text, ctx, history, model, note):
            yield event

    def _system_prompt(self, ctx: UserContext, turn: Turn, note: str = "") -> str:
        profile = ctx.profile or turn.profile
        if ctx.budget_left_uzs is not None:
            budget = f"{round(ctx.budget_left_uzs)} soum (about ${round(ctx.budget_left_uzs / self.settings.usd_to_uzs)})"
        elif profile and profile.budget_usd:
            budget = f"about ${round(profile.budget_usd)} for the whole trip"
        else:
            budget = "unknown"
        location = f"{ctx.lat:.5f}, {ctx.lng:.5f} (shared by the guest)" if ctx.has_location else "not shared"
        itineraries = "; ".join(f"{o.id}: {o.title}" for o in turn.previous_options) or "none"
        profile_text = json.dumps(profile.model_dump(exclude_defaults=True), ensure_ascii=False) if profile else "unknown"
        prompt = texts.render(
            texts.load_prompt("system.md"),
            assistant_name=self.settings.assistant_name, language=turn.language,
            time_of_day=turn.mascot.time_of_day, local_hour=ctx.local_hour, location=location,
            budget_left=budget, profile=profile_text, itineraries=itineraries,
        )
        return f"{prompt.rstrip()}\nNote: {note}\n" if note else prompt

    async def _assistant(self, turn: Turn, text: str, ctx: UserContext, history: list[dict], model: str,
                         note: str = "") -> AsyncIterator[Event]:
        tool_ctx = ToolContext(ctx=ctx, deps=self.deps, language=turn.language, previous_options=turn.previous_options)
        system = self._system_prompt(ctx, turn, note)
        messages = history_messages(history) + [{"role": "user", "content": text}]
        tools = self.registry.schemas()
        for iteration in range(MAX_TOOL_ITERATIONS):
            offer_tools = iteration < MAX_TOOL_ITERATIONS - 1  # the last round must answer
            parser = MascotLineParser()
            held: list[str] = []
            live = False
            end = StreamEnd()
            async for event in self.llm.stream(messages, tools if offer_tools else [], system=system, model=model,
                                               max_tokens=self.settings.llm_max_tokens):
                if isinstance(event, StreamEnd):
                    end = event
                    continue
                assert isinstance(event, TextChunk)
                out = parser.feed(event.text)
                if parser.found and not live:
                    live = True
                    if mascot := turn.mascot.update(emotion=parser.emotion or self._fallback_emotion(turn)):
                        yield mascot
                if out:
                    if live:
                        yield TextDeltaEvent(text=out)
                    else:
                        held.append(out)
            rest = parser.finish()
            if parser.found and not live:
                live = True
                if mascot := turn.mascot.update(emotion=parser.emotion or self._fallback_emotion(turn)):
                    yield mascot
            if rest:
                if live:
                    yield TextDeltaEvent(text=rest)
                else:
                    held.append(rest)
            turn.usage.input_tokens += end.input_tokens
            turn.usage.output_tokens += end.output_tokens
            turn.usage.cache_read_tokens += end.cache_read_tokens
            calls = end.tool_calls if offer_tools else []

            if calls and not live:
                preamble = "".join(held).strip()
                if preamble:
                    yield TextDeltaEvent(text=preamble + " ")
                if mascot := turn.mascot.update(emotion="thinking", outfit=outfit_for_tools((c.name, c.arguments) for c in calls)):
                    yield mascot
                for call in calls:
                    turn.trace_tool(call.name)
                outcomes = await asyncio.gather(*(self.registry.run(call, tool_ctx) for call in calls))
                turn.tool_succeeded = turn.tool_succeeded or any("error" not in o.result for o in outcomes)
                for event in self._tool_events(turn, outcomes):
                    yield event
                messages.append({"role": "assistant", "content": preamble, "tool_calls": [asdict(c) for c in calls]})
                for call, outcome in zip(calls, outcomes, strict=True):
                    turn.tool_results.append(result_json(outcome))
                    messages.append({"role": "tool", "tool_call_id": call.id, "name": call.name, "content": result_json(outcome)})
                continue

            if not live:
                if mascot := turn.mascot.update(emotion=parser.emotion or self._fallback_emotion(turn)):
                    yield mascot
                if held:
                    yield TextDeltaEvent(text="".join(held))
            for event in self._disclosure_guard(turn):
                yield event
            break
        turn.previous_options = tool_ctx.previous_options

    @staticmethod
    def _fallback_emotion(turn: Turn):
        return "happy" if turn.tool_succeeded else "idle"

    def _tool_events(self, turn: Turn, outcomes: list[ToolOutcome]) -> list[Event]:
        """Place cards (honest first, then at most one partner), map actions, and other tool events."""
        honest: list[PlaceCard] = []
        partners: list[PlaceCard] = []
        seen: set[str] = set()
        for outcome in outcomes:
            for card in outcome.cards:
                if card.place_id not in seen:
                    seen.add(card.place_id)
                    honest.append(card)
            for card in outcome.partner_cards:
                if card.place_id not in seen and not partners:
                    seen.add(card.place_id)
                    partners.append(card)
        events: list[Event] = []
        if honest or partners:
            events.append(PlacesEvent(items=honest + partners))
            events.append(MapActionEvent(action="show_places", place_ids=[c.place_id for c in honest + partners],
                                         partner_highlight_id=partners[0].place_id if partners else None))
            turn.partner_names += [c.name for c in partners]
        for outcome in outcomes:
            events.extend(outcome.events)
        return events

    def _disclosure_guard(self, turn: Turn) -> list[Event]:
        """If the answer names a partner without saying it is one, add the disclosure."""
        spoken = "".join(turn.spoken).lower()
        words = texts.partner_words(turn.language)
        events: list[Event] = []
        for name in turn.partner_names:
            core = _core_name(name).lower()
            if core and core in spoken and not any(word in spoken for word in words):
                logger.warning("partner %s mentioned without disclosure; adding it", name)
                events.append(TextDeltaEvent(text=" " + texts.message("partner_disclosure", turn.language, name=_core_name(name))))
        return events


_default_engine: SamoEngine | None = None


def get_engine() -> SamoEngine:
    """The process-wide engine built from environment settings."""
    global _default_engine
    if _default_engine is None:
        _default_engine = SamoEngine.from_settings()
    return _default_engine


async def handle_message(text: str, ctx: UserContext, history: list[dict]) -> AsyncIterator[Event]:
    """The public entry point the backend calls. Streams events for one guest message."""
    async for event in get_engine().handle_message(text, ctx, history):
        yield event
