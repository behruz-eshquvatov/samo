import json

from samo_ai.contract import UserContext
from samo_ai.llm.client import ToolCall
from samo_ai.tests.conftest import run
from samo_ai.tools.registry import TOOLS, ToolContext, ToolRegistry

EXPECTED = {"search_places", "find_partners", "get_route", "build_itinerary", "modify_itinerary",
            "get_landmark_info", "get_nearby_story", "show_on_map", "lookup_product_price"}


def test_tool_schemas_are_valid_and_compact():
    schemas = ToolRegistry().schemas()
    assert {s["name"] for s in schemas} == EXPECTED
    for schema in schemas:
        params = schema["parameters"]
        assert params["type"] == "object" and "properties" in params
        assert schema["description"] and len(schema["description"]) < 200
        text = json.dumps(params)
        assert '"title"' not in text and '{"type": "null"}' not in text
        for required in params.get("required", []):
            assert required in params["properties"]
    assert len(TOOLS) == len(EXPECTED)


def tool_ctx(engine, **fields) -> ToolContext:
    return ToolContext(ctx=UserContext(session_id="t", **fields), deps=engine.deps, language="en")


def test_errors_come_back_as_data(engine):
    registry = ToolRegistry()
    unknown = run(registry.run(ToolCall("1", "launch_rocket", {}), tool_ctx(engine)))
    assert "error" in unknown.result
    invalid = run(registry.run(ToolCall("2", "build_itinerary", {"days": "many"}), tool_ctx(engine)))
    assert "Invalid arguments" in invalid.result["error"]
    no_origin = run(registry.run(ToolCall("3", "get_route", {"origin": "current_location", "destination": "Registan"}), tool_ctx(engine)))
    assert "error" in no_origin.result


def test_search_uses_guest_location_and_returns_cards(engine):
    outcome = run(ToolRegistry().run(ToolCall("1", "search_places", {"query": "plov", "type": "restaurant"}),
                                     tool_ctx(engine, lat=39.6547, lng=66.9758)))
    assert outcome.result["places"] and outcome.cards
    assert all(not card.sponsored for card in outcome.cards)
    assert all("walk_minutes_estimate" in place for place in outcome.result["places"])


def test_partner_tool_needs_location_and_marks_sponsored(engine):
    registry = ToolRegistry()
    none = run(registry.run(ToolCall("1", "find_partners", {"category": "restaurant"}), tool_ctx(engine)))
    assert none.result["partners"] == [] and not none.partner_cards
    found = run(registry.run(ToolCall("2", "find_partners", {"category": "restaurant"}), tool_ctx(engine, lat=41.3111, lng=69.2797)))
    assert len(found.partner_cards) == 1 and found.partner_cards[0].sponsored
    assert found.result["partners"][0]["is_partner"] is True


def test_route_resolves_names_in_any_script(engine):
    registry = ToolRegistry()
    for destination in ("Gur-e-Amir Mausoleum", "smk-gur-emir", "Гур-Эмир", "39.6484,66.9690"):
        outcome = run(registry.run(ToolCall("1", "get_route", {"origin": "current_location", "destination": destination}),
                                   tool_ctx(engine, lat=39.6547, lng=66.9758)))
        assert 5 <= outcome.result["duration_min"] <= 20, destination
        assert outcome.result["estimate"] is True  # mock routing is always labelled
        assert outcome.events[0].action == "show_route"


def test_show_on_map_emits_map_action(engine):
    outcome = run(ToolRegistry().run(ToolCall("1", "show_on_map", {"place_ids": ["smk-registan"]}), tool_ctx(engine)))
    assert outcome.events[0].action == "show_places" and outcome.events[0].place_ids == ["smk-registan"]


def test_lookup_product_price_returns_estimates(engine):
    registry = ToolRegistry()
    found = run(registry.run(ToolCall("1", "lookup_product_price", {"query": "adras fabric"}), tool_ctx(engine)))
    assert found.result["items"]
    first = found.result["items"][0]
    assert "Adras fabric" in first["product"]
    assert first["price_usd"] == 15.0
    assert first["approx_price_uzs"] == 187500

    missing = run(registry.run(ToolCall("2", "lookup_product_price", {"query": "nonexistent_xyz_item"}), tool_ctx(engine)))
    assert missing.result["items"] == []
    assert "No matching product" in missing.result["note"]
