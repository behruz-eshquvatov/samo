"""Provider adapters, tested without network: a fake Anthropic client and an httpx mock transport."""

import json
from types import SimpleNamespace

import httpx
import pytest

from samo_ai.llm.client import (
    DYNAMIC_MARKER,
    AnthropicLLM,
    FallbackLLM,
    LLMError,
    OpenAICompatLLM,
    StreamEnd,
    TextChunk,
    to_anthropic_messages,
)
from samo_ai.llm.mock import MockLLM
from samo_ai.tests.conftest import run

CONVERSATION = [
    {"role": "assistant", "content": "orphan greeting"},
    {"role": "user", "content": "Plov near me?"},
    {"role": "assistant", "content": "", "tool_calls": [
        {"id": "t1", "name": "search_places", "arguments": {"query": "plov"}},
        {"id": "t2", "name": "find_partners", "arguments": {"category": "restaurant"}},
    ]},
    {"role": "tool", "tool_call_id": "t1", "name": "search_places", "content": '{"places": []}'},
    {"role": "tool", "tool_call_id": "t2", "name": "find_partners", "content": '{"partners": []}'},
]


def test_anthropic_message_conversion():
    converted = to_anthropic_messages(CONVERSATION)
    assert converted[0] == {"role": "user", "content": [{"type": "text", "text": "Plov near me?"}]}
    assert [b["type"] for b in converted[1]["content"]] == ["tool_use", "tool_use"]
    # Both results go back in ONE user message, as the API expects for parallel calls.
    assert converted[2]["role"] == "user"
    assert [b["tool_use_id"] for b in converted[2]["content"]] == ["t1", "t2"]


class FakeStream:
    def __init__(self, final):
        self.final = final

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    def __aiter__(self):
        async def events():
            yield SimpleNamespace(type="text", text='{"emotion":"happy"}\n')
            yield SimpleNamespace(type="text", text="Hello")
        return events()

    async def get_final_message(self):
        return self.final


def make_anthropic(final) -> tuple[AnthropicLLM, dict]:
    llm = AnthropicLLM("test-key", timeout_s=5, effort="low", thinking="off")
    captured: dict = {}

    def stream(**kwargs):
        captured.update(kwargs)
        return FakeStream(final)

    llm._client = SimpleNamespace(messages=SimpleNamespace(stream=stream))
    return llm, captured


def final_message(stop_reason="tool_use", content=None):
    usage = SimpleNamespace(input_tokens=100, output_tokens=20, cache_read_input_tokens=900, cache_creation_input_tokens=0)
    return SimpleNamespace(stop_reason=stop_reason, content=content or [], usage=usage)


def test_anthropic_stream_request_and_result():
    tool_block = SimpleNamespace(type="tool_use", id="t1", name="search_places", input={"query": "plov"})
    llm, captured = make_anthropic(final_message(content=[tool_block]))
    tools = [{"name": "search_places", "description": "d", "parameters": {"type": "object", "properties": {}}}]

    async def go():
        return [e async for e in llm.stream([{"role": "user", "content": "hi"}], tools,
                                            system=f"STATIC{DYNAMIC_MARKER}DYNAMIC", model="claude-haiku-5-5")]

    events = run(go())
    assert [e.text for e in events if isinstance(e, TextChunk)] == ['{"emotion":"happy"}\n', "Hello"]
    end = events[-1]
    assert isinstance(end, StreamEnd) and end.tool_calls[0].arguments == {"query": "plov"}
    assert end.cache_read_tokens == 900
    assert captured["model"] == "claude-haiku-5-5"
    assert captured["thinking"] == {"type": "disabled"} and captured["output_config"] == {"effort": "low"}
    assert captured["system"][0] == {"type": "text", "text": "STATIC", "cache_control": {"type": "ephemeral"}}
    assert captured["system"][1] == {"type": "text", "text": "DYNAMIC"}
    assert captured["tools"][0]["input_schema"] == {"type": "object", "properties": {}}
    assert "temperature" not in captured


def test_anthropic_refusal_and_truncated_tool_call():
    llm, _ = make_anthropic(final_message(stop_reason="refusal"))

    async def go():
        return [e async for e in llm.stream([{"role": "user", "content": "x"}], [], system="s", model="m")]

    with pytest.raises(LLMError) as error:
        run(go())
    assert error.value.code == "refused"
    cut = SimpleNamespace(type="tool_use", id="t", name="get_route", input={"origin": "cur"})
    llm, _ = make_anthropic(final_message(stop_reason="max_tokens", content=[cut]))
    assert run(go())[-1].tool_calls == []


def sse(*chunks) -> bytes:
    return "".join(f"data: {json.dumps(c)}\n\n" for c in chunks).encode() + b"data: [DONE]\n\n"


def test_openai_compat_streams_text_and_tool_calls():
    body = sse(
        {"choices": [{"delta": {"content": "Hel"}}]},
        {"choices": [{"delta": {"content": "lo"}}]},
        {"choices": [{"delta": {"tool_calls": [{"index": 0, "id": "c1", "function": {"name": "get_route", "arguments": '{"origin":'}}]}}]},
        {"choices": [{"delta": {"tool_calls": [{"index": 0, "function": {"arguments": '"here","destination":"Registan"}'}}]}, "finish_reason": "tool_calls"}]},
        {"choices": [], "usage": {"prompt_tokens": 50, "completion_tokens": 9}},
    )
    seen = {}

    def handler(request):
        seen["payload"] = json.loads(request.content)
        seen["auth"] = request.headers.get("authorization")
        return httpx.Response(200, content=body, headers={"content-type": "text/event-stream"})

    llm = OpenAICompatLLM("http://ollama/v1", None, timeout_s=5, client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))

    async def go():
        return [e async for e in llm.stream([{"role": "user", "content": "hi"}],
                                            [{"name": "get_route", "description": "d", "parameters": {}}],
                                            system=f"A{DYNAMIC_MARKER}B", model="qwen3:8b")]

    events = run(go())
    assert "".join(e.text for e in events if isinstance(e, TextChunk)) == "Hello"
    end = events[-1]
    assert end.tool_calls[0].name == "get_route"
    assert end.tool_calls[0].arguments == {"origin": "here", "destination": "Registan"}
    assert (end.input_tokens, end.output_tokens) == (50, 9)
    assert seen["payload"]["messages"][0] == {"role": "system", "content": "AB"}
    assert seen["payload"]["tools"][0]["type"] == "function" and seen["auth"] is None


def test_openai_compat_retries_then_fails_cleanly(monkeypatch):
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        return httpx.Response(503, text="busy")

    monkeypatch.setattr("samo_ai.llm.client.asyncio.sleep", lambda s: _noop())
    llm = OpenAICompatLLM("http://x/v1", "k", timeout_s=5, client=httpx.AsyncClient(transport=httpx.MockTransport(handler)))

    async def go():
        return [e async for e in llm.stream([{"role": "user", "content": "hi"}], [], system="s", model="m")]

    with pytest.raises(LLMError) as error:
        run(go())
    assert error.value.code == "provider_down" and calls["n"] == 3  # first try + 2 retries


async def _noop():
    return None


class DownLLM:
    async def stream(self, *args, **kwargs):
        raise LLMError("provider_down", "down")
        yield  # pragma: no cover

    async def complete_json(self, **kwargs):
        raise LLMError("timeout", "slow")


def test_fallback_is_tried_once():
    llm = FallbackLLM(DownLLM(), MockLLM(), "backup-model")

    async def go():
        return [e async for e in llm.stream([{"role": "user", "content": "Hi!"}], [], system="Reply language: en", model="m")]

    assert "Hi" in "".join(e.text for e in run(go()) if isinstance(e, TextChunk))
    result = run(llm.complete_json(system="s", user="I'm from Japan, 2 days", schema={}, model="m"))
    assert result.data["origin_country"] == "Japan"
