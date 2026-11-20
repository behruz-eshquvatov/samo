"""The blueprint's demo scenarios, plus the contract guarantees."""

from samo_ai.chat.engine import SamoEngine
from samo_ai.contract import UserContext
from samo_ai.llm.client import LLMError, StreamEnd, TextChunk
from samo_ai.tests.conftest import SAMARKAND, TASHKENT, collect, run, spoken


def test_scenario_1_greeting(engine):
    for language in ("en", "ru", "uz"):
        events, _ = run(collect(engine, "", mode="onboarding", language=language))
        assert spoken(events).startswith("Assalomu alaykum!")
        assert events[-1].type == "done"


def test_scenario_2_demo_conversation(engine):
    events, trace = run(collect(engine, "I have 2 days in Tashkent, $100, I hate museums, and I'm hungry now",
                                mode="onboarding", **TASHKENT))
    types = [e.type for e in events]
    profile = next(e for e in events if e.type == "profile")
    assert profile.fields["stay_days"] == 2 and profile.fields["budget_usd"] == 100
    assert "museum" in profile.fields["excluded_categories"] and "origin_country" in profile.missing
    # scholar (planning) then chef (food)
    outfits = trace["outfits"]
    assert outfits.index("scholar") < outfits.index("chef")
    options = next(e for e in events if e.type == "itinerary_options").options
    assert 2 <= len(options) <= 3
    assert all(s.category not in {"museum", "gallery"} for o in options for d in o.days for s in d.stops)
    places = next(e for e in events if e.type == "places")
    assert places.items[-1].sponsored and not any(c.sponsored for c in places.items[:-1])
    map_action = next(e for e in events if e.type == "map_action" and e.action == "show_places")
    assert map_action.partner_highlight_id == places.items[-1].place_id
    said = spoken(events).lower()
    assert "partner" in said
    assert types[0] == "mascot" and types[-1] == "done"


def test_partner_without_location_is_never_mentioned(engine):
    events, trace = run(collect(engine, "Where can I eat plov?"))
    assert trace["partners"] == []
    assert "partner" not in spoken(events).lower()


def test_landmark_answer_comes_from_knowledge_base(engine):
    events, trace = run(collect(engine, "Tell me about Registan"))
    assert trace["tools"] == ["get_landmark_info"]
    assert "sandy place" in spoken(events)


def test_audio_guide_story_with_direction(engine):
    events, trace = run(collect(engine, "What is this place?", heading=0, lat=39.6547, lng=66.9735))
    assert trace["tools"] == ["get_nearby_story"]
    assert spoken(events).startswith("Look to your right")
    assert any(e.type == "map_action" and e.action == "fly_to" for e in events)


def test_voice_style_plan_edit_uses_history(engine):
    events, _ = run(collect(engine, "Plan 2 days in Samarkand"))
    options = next(e for e in events if e.type == "itinerary_options").options
    history = [{"role": "user", "content": "Plan 2 days in Samarkand"},
               {"role": "assistant", "content": spoken(events), "itinerary_options": [o.model_dump() for o in options]}]
    events, trace = run(collect(engine, "Keep option A but no museums", history=history))
    assert trace["tools"] == ["modify_itinerary"]
    updated = next(e for e in events if e.type == "itinerary_options").options
    option_a = next(o for o in updated if o.id == "A")
    assert all(s.category != "museum" for d in option_a.days for s in d.stops)


def test_foreign_trip_declined_without_tools(engine):
    events, trace = run(collect(engine, "Plan a trip to Paris"))
    assert trace["tools"] == []
    assert "Uzbekistan" in spoken(events)


def test_input_limits(engine):
    events, _ = run(collect(engine, "a" * 5000))
    assert [e.type for e in events] == ["mascot", "error", "done"]
    assert events[1].code == "input_too_long"
    events, _ = run(collect(engine, "   "))
    assert events[1].code == "empty_input"


class BrokenLLM:
    async def stream(self, messages, tools, *, system, model, max_tokens=1024):
        raise LLMError("provider_down", "down")
        yield  # pragma: no cover

    async def complete_json(self, **kwargs):
        raise LLMError("provider_down", "down")


def test_provider_down_gives_friendly_error_then_done(engine):
    broken = SamoEngine(engine.settings, BrokenLLM(), engine.deps)
    events, _ = run(collect(broken, "Расскажи про Регистан", language="ru"))
    assert [e.type for e in events] == ["mascot", "error", "done"]
    assert events[1].code == "provider_down" and "интернет" in events[1].message


class LeakyPartnerLLM:
    """Names the partner but 'forgets' to say it is one."""

    def __init__(self):
        self.calls = 0

    async def stream(self, messages, tools, *, system, model, max_tokens=1024):
        self.calls += 1
        if self.calls == 1:
            from samo_ai.llm.client import ToolCall
            yield StreamEnd(tool_calls=[ToolCall("1", "find_partners", {"category": "restaurant"})])
            return
        yield TextChunk('{"emotion":"happy"}\nTry Chustiy Chaikhana, it has a terrace.')
        yield StreamEnd()

    async def complete_json(self, **kwargs):
        raise LLMError("bad_request", "unused")


def test_disclosure_guard_adds_missing_partner_label(engine):
    leaky = SamoEngine(engine.settings, LeakyPartnerLLM(), engine.deps)
    events, _ = run(collect(leaky, "food?", **TASHKENT))
    assert spoken(events).endswith("Chustiy Chaikhana is a Samo partner.")


class ChattyToolLLM:
    """Keeps calling tools forever; the loop must stop at 5 iterations and answer."""

    def __init__(self):
        self.tool_rounds = 0
        self.offered_tools = []

    async def stream(self, messages, tools, *, system, model, max_tokens=1024):
        from samo_ai.llm.client import ToolCall
        self.offered_tools.append(bool(tools))
        if tools:
            self.tool_rounds += 1
            yield StreamEnd(tool_calls=[ToolCall(str(self.tool_rounds), "show_on_map", {"place_ids": []})])
        else:
            yield TextChunk('{"emotion":"idle"}\nDone.')
            yield StreamEnd()

    async def complete_json(self, **kwargs):
        raise LLMError("bad_request", "unused")


def test_tool_loop_is_capped_at_five_iterations(engine):
    llm = ChattyToolLLM()
    events, _ = run(collect(SamoEngine(engine.settings, llm, engine.deps), "show me everything", **SAMARKAND))
    assert llm.offered_tools == [True, True, True, True, False]
    assert spoken(events) == "Done."


def test_stateless_between_sessions(engine):
    ctx_a = UserContext(session_id="a", language="ru")
    ctx_b = UserContext(session_id="b", language="en")

    async def both():
        a = [e async for e in engine.handle_message("Привет", ctx_a, [])]
        b = [e async for e in engine.handle_message("Hi!", ctx_b, [])]
        return a, b

    a, b = run(both())
    assert a[-1].language == "ru" and b[-1].language == "en"


def test_events_serialize_to_json_with_type(engine):
    events, _ = run(collect(engine, "I'm hungry", **TASHKENT))
    for event in events:
        assert f'"type":"{event.type}"' in event.model_dump_json()
