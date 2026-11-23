"""One streaming interface over every LLM provider.

    stream(messages, tools, system=..., model=...) -> AsyncIterator[TextChunk | StreamEnd]

Messages use a neutral format so the engine never depends on a provider:
    {"role": "user", "content": str}
    {"role": "assistant", "content": str, "tool_calls": [{"id", "name", "arguments": dict}]}
    {"role": "tool", "tool_call_id": str, "name": str, "content": str}
Tools are {"name", "description", "parameters": <JSON schema>}.

Providers: `anthropic` (official SDK, recommended), `openai_compat` (any Chat Completions
server: Ollama, Groq, OpenRouter, ... — the free option) and `mock` (offline).
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Protocol

import httpx

from samo_ai.config import Settings

logger = logging.getLogger(__name__)
DYNAMIC_MARKER = "<!-- dynamic -->"


@dataclass
class ToolCall:
    id: str
    name: str
    arguments: dict


@dataclass
class TextChunk:
    text: str


@dataclass
class StreamEnd:
    tool_calls: list[ToolCall] = field(default_factory=list)
    stop_reason: str = "end_turn"
    input_tokens: int = 0
    output_tokens: int = 0
    cache_read_tokens: int = 0


LLMEvent = TextChunk | StreamEnd


class LLMError(Exception):
    """A provider failure the engine turns into a user-friendly `error` event."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code  # provider_down | timeout | refused | bad_request


@dataclass
class JsonResult:
    data: dict
    input_tokens: int = 0
    output_tokens: int = 0


class LLMClient(Protocol):
    def stream(
        self, messages: list[dict], tools: list[dict], *, system: str, model: str, max_tokens: int = 1024
    ) -> AsyncIterator[LLMEvent]: ...

    async def complete_json(self, *, system: str, user: str, schema: dict, model: str) -> JsonResult: ...


# --- Anthropic ------------------------------------------------------------------------------


def to_anthropic_messages(messages: list[dict]) -> list[dict]:
    """Neutral messages → Anthropic content blocks. Tool results become user tool_result blocks."""
    converted: list[dict] = []

    def append(role: str, blocks: list[dict]) -> None:
        if converted and converted[-1]["role"] == role:
            converted[-1]["content"].extend(blocks)
        else:
            converted.append({"role": role, "content": list(blocks)})

    for message in messages:
        role = message["role"]
        if role == "tool":
            append("user", [{"type": "tool_result", "tool_use_id": message["tool_call_id"], "content": message["content"]}])
        elif role == "assistant":
            blocks: list[dict] = []
            if message.get("content"):
                blocks.append({"type": "text", "text": message["content"]})
            for call in message.get("tool_calls", []):
                blocks.append({"type": "tool_use", "id": call["id"], "name": call["name"], "input": call["arguments"]})
            if blocks:
                append("assistant", blocks)
        elif message.get("content"):
            append("user", [{"type": "text", "text": message["content"]}])
    while converted and converted[0]["role"] != "user":
        converted.pop(0)
    return converted


class AnthropicLLM:
    """Claude through the official `anthropic` SDK. System prompt and tools are prompt-cached."""

    def __init__(self, api_key: str, *, timeout_s: float, effort: str, thinking: str) -> None:
        import anthropic

        self._anthropic = anthropic
        self._client = anthropic.AsyncAnthropic(api_key=api_key, timeout=timeout_s, max_retries=2)
        self._effort = effort
        self._thinking = thinking

    def _common(self, model: str, system: str) -> dict:
        # The fixed part of the prompt (with the tools before it) is cached; the per-turn part
        # after the marker is not, so changing values never invalidates the cache.
        static, _, dynamic = system.partition(DYNAMIC_MARKER)
        blocks: list[dict] = [{"type": "text", "text": static, "cache_control": {"type": "ephemeral"}}]
        if dynamic.strip():
            blocks.append({"type": "text", "text": dynamic.strip()})
        kwargs: dict = {"model": model, "system": blocks, "output_config": {"effort": self._effort}}
        if self._thinking == "off":
            kwargs["thinking"] = {"type": "disabled"}
        elif self._thinking == "adaptive":
            kwargs["thinking"] = {"type": "adaptive"}
        return kwargs

    def _error(self, error: Exception) -> LLMError:
        a = self._anthropic
        if isinstance(error, a.APITimeoutError):
            return LLMError("timeout", "The language model timed out.")
        if isinstance(error, a.APIConnectionError):
            return LLMError("provider_down", "The language model is unreachable.")
        if isinstance(error, a.RateLimitError):
            return LLMError("provider_down", "The language model is rate limited.")
        if isinstance(error, a.APIStatusError) and error.status_code >= 500:
            return LLMError("provider_down", f"The language model failed ({error.status_code}).")
        return LLMError("bad_request", f"The language model rejected the request: {error}")

    async def stream(
        self, messages: list[dict], tools: list[dict], *, system: str, model: str, max_tokens: int = 1024
    ) -> AsyncIterator[LLMEvent]:
        kwargs = self._common(model, system)
        kwargs["max_tokens"] = max_tokens
        kwargs["messages"] = to_anthropic_messages(messages)
        if tools:
            kwargs["tools"] = [
                {"name": t["name"], "description": t["description"], "input_schema": t["parameters"]} for t in tools
            ]
        try:
            async with self._client.messages.stream(**kwargs) as stream:
                async for event in stream:
                    if event.type == "text":
                        yield TextChunk(event.text)
                final = await stream.get_final_message()
        except self._anthropic.APIError as error:
            raise self._error(error) from error

        if final.stop_reason == "refusal":
            raise LLMError("refused", "The model declined this request.")
        calls = [
            ToolCall(id=block.id, name=block.name, arguments=block.input if isinstance(block.input, dict) else {})
            for block in final.content
            if block.type == "tool_use"
        ]
        if final.stop_reason == "max_tokens" and calls:
            logger.warning("tool call truncated by max_tokens; dropping it")
            calls = []
        usage = final.usage
        cache_read = getattr(usage, "cache_read_input_tokens", 0) or 0
        cache_write = getattr(usage, "cache_creation_input_tokens", 0) or 0
        yield StreamEnd(
            tool_calls=calls,
            stop_reason=final.stop_reason or "end_turn",
            input_tokens=usage.input_tokens + cache_write,
            output_tokens=usage.output_tokens,
            cache_read_tokens=cache_read,
        )

    async def complete_json(self, *, system: str, user: str, schema: dict, model: str) -> JsonResult:
        kwargs = self._common(model, system)
        kwargs["output_config"] = {**kwargs["output_config"], "format": {"type": "json_schema", "schema": schema}}
        try:
            response = await self._client.messages.create(
                max_tokens=1024, messages=[{"role": "user", "content": user}], **kwargs
            )
        except self._anthropic.APIError as error:
            raise self._error(error) from error
        if response.stop_reason == "refusal":
            raise LLMError("refused", "The model declined this request.")
        text = next((block.text for block in response.content if block.type == "text"), "{}")
        return JsonResult(json.loads(text), response.usage.input_tokens, response.usage.output_tokens)


# --- OpenAI-compatible (Ollama, Groq, OpenRouter, ...) -------------------------------------


def to_openai_messages(system: str, messages: list[dict]) -> list[dict]:
    converted: list[dict] = [{"role": "system", "content": system.replace(DYNAMIC_MARKER, "")}]
    for message in messages:
        if message["role"] == "assistant" and message.get("tool_calls"):
            converted.append({
                "role": "assistant",
                "content": message.get("content") or None,
                "tool_calls": [
                    {"id": c["id"], "type": "function",
                     "function": {"name": c["name"], "arguments": json.dumps(c["arguments"], ensure_ascii=False)}}
                    for c in message["tool_calls"]
                ],
            })
        elif message["role"] == "tool":
            converted.append({"role": "tool", "tool_call_id": message["tool_call_id"], "content": message["content"]})
        else:
            converted.append({"role": message["role"], "content": message.get("content", "")})
    return converted


class OpenAICompatLLM:
    """Any Chat Completions server with streaming and function calling."""

    RETRY_STATUS = {429, 500, 502, 503, 504}

    def __init__(self, base_url: str, api_key: str | None, *, timeout_s: float, client: httpx.AsyncClient | None = None) -> None:
        self._url = base_url.rstrip("/") + "/chat/completions"
        self._headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
        self._client = client or httpx.AsyncClient(timeout=httpx.Timeout(timeout_s, connect=5.0))

    async def _post_stream(self, payload: dict) -> httpx.Response:
        """Open the streaming response, retrying up to 2 times with backoff on 429/5xx."""
        for attempt in range(3):
            try:
                request = self._client.build_request("POST", self._url, json=payload, headers=self._headers)
                response = await self._client.send(request, stream=True)
            except httpx.TimeoutException as error:
                if attempt == 2:
                    raise LLMError("timeout", "The language model timed out.") from error
            except httpx.HTTPError as error:
                if attempt == 2:
                    raise LLMError("provider_down", "The language model is unreachable.") from error
            else:
                if response.status_code < 400:
                    return response
                body = (await response.aread())[:300]
                await response.aclose()
                if response.status_code not in self.RETRY_STATUS or attempt == 2:
                    code = "provider_down" if response.status_code in self.RETRY_STATUS else "bad_request"
                    raise LLMError(code, f"LLM HTTP {response.status_code}: {body!r}")
            await asyncio.sleep(0.5 * 2**attempt)
        raise LLMError("provider_down", "The language model is unreachable.")

    async def stream(
        self, messages: list[dict], tools: list[dict], *, system: str, model: str, max_tokens: int = 1024
    ) -> AsyncIterator[LLMEvent]:
        payload: dict = {
            "model": model,
            "messages": to_openai_messages(system, messages),
            "max_tokens": max_tokens,
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        if tools:
            payload["tools"] = [{"type": "function", "function": t} for t in tools]
        response = await self._post_stream(payload)
        partial: dict[int, dict] = {}
        end = StreamEnd()
        try:
            async for line in response.aiter_lines():
                if not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                chunk = json.loads(data)
                if chunk.get("usage"):
                    end.input_tokens = chunk["usage"].get("prompt_tokens", 0) or 0
                    end.output_tokens = chunk["usage"].get("completion_tokens", 0) or 0
                for choice in chunk.get("choices", []):
                    delta = choice.get("delta", {})
                    if delta.get("content"):
                        yield TextChunk(delta["content"])
                    for call in delta.get("tool_calls") or []:
                        slot = partial.setdefault(call.get("index", 0), {"id": "", "name": "", "arguments": ""})
                        slot["id"] = call.get("id") or slot["id"]
                        function = call.get("function") or {}
                        slot["name"] += function.get("name") or ""
                        slot["arguments"] += function.get("arguments") or ""
                    if choice.get("finish_reason"):
                        end.stop_reason = choice["finish_reason"]
        except httpx.TimeoutException as error:
            raise LLMError("timeout", "The language model timed out.") from error
        except httpx.HTTPError as error:
            raise LLMError("provider_down", "The language model connection broke.") from error
        finally:
            await response.aclose()
        for index, slot in sorted(partial.items()):
            try:
                arguments = json.loads(slot["arguments"] or "{}")
            except json.JSONDecodeError:
                logger.warning("unparseable tool arguments for %s", slot["name"])
                arguments = {"__invalid_json__": slot["arguments"][:200]}
            end.tool_calls.append(ToolCall(id=slot["id"] or f"call_{index}", name=slot["name"], arguments=arguments))
        yield end

    async def complete_json(self, *, system: str, user: str, schema: dict, model: str) -> JsonResult:
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": f"{system}\n\nReply with one JSON object matching this schema:\n{json.dumps(schema)}"},
                {"role": "user", "content": user},
            ],
            "response_format": {"type": "json_object"},
            "max_tokens": 1024,
        }
        try:
            response = await self._client.post(self._url, json=payload, headers=self._headers)
        except httpx.TimeoutException as error:
            raise LLMError("timeout", "The language model timed out.") from error
        except httpx.HTTPError as error:
            raise LLMError("provider_down", "The language model is unreachable.") from error
        if response.status_code >= 400:
            raise LLMError("provider_down" if response.status_code >= 500 else "bad_request", f"LLM HTTP {response.status_code}")
        body = response.json()
        usage = body.get("usage") or {}
        try:
            data = json.loads(body["choices"][0]["message"]["content"])
        except (KeyError, IndexError, TypeError, json.JSONDecodeError) as error:
            raise LLMError("bad_request", "The language model returned invalid JSON.") from error
        return JsonResult(data, usage.get("prompt_tokens", 0) or 0, usage.get("completion_tokens", 0) or 0)


# --- Fallback and factory ---------------------------------------------------------------------


class FallbackLLM:
    """Try the primary provider; if it fails before producing output, try the fallback once."""

    def __init__(self, primary: LLMClient, fallback: LLMClient, fallback_model: str) -> None:
        self.primary = primary
        self.fallback = fallback
        self.fallback_model = fallback_model

    async def stream(
        self, messages: list[dict], tools: list[dict], *, system: str, model: str, max_tokens: int = 1024
    ) -> AsyncIterator[LLMEvent]:
        produced = False
        try:
            async for event in self.primary.stream(messages, tools, system=system, model=model, max_tokens=max_tokens):
                produced = True
                yield event
            return
        except LLMError as error:
            if produced or error.code == "refused":
                raise
            logger.warning("primary LLM failed (%s); trying fallback", error.code)
        async for event in self.fallback.stream(
            messages, tools, system=system, model=self.fallback_model, max_tokens=max_tokens
        ):
            yield event

    async def complete_json(self, *, system: str, user: str, schema: dict, model: str) -> JsonResult:
        try:
            return await self.primary.complete_json(system=system, user=user, schema=schema, model=model)
        except LLMError as error:
            if error.code == "refused":
                raise
            logger.warning("primary LLM failed (%s); trying fallback", error.code)
            return await self.fallback.complete_json(system=system, user=user, schema=schema, model=self.fallback_model)


def _make(provider: str, base_url: str | None, api_key: str | None, settings: Settings) -> LLMClient:
    if provider == "anthropic":
        assert api_key, "validated in config"
        return AnthropicLLM(api_key, timeout_s=settings.llm_timeout_s, effort=settings.llm_effort, thinking=settings.llm_thinking)
    if provider == "openai_compat":
        assert base_url, "validated in config"
        return OpenAICompatLLM(base_url, api_key, timeout_s=settings.llm_timeout_s)
    from samo_ai.llm.mock import MockLLM

    return MockLLM()


def build_llm(settings: Settings) -> LLMClient:
    """The configured LLM, wrapped with the fallback provider when one is set."""
    primary = _make(settings.llm_provider, settings.llm_base_url, settings.llm_api_key, settings)
    if settings.llm_fallback_provider and settings.llm_fallback_model:
        fallback = _make(
            settings.llm_fallback_provider, settings.llm_fallback_base_url, settings.llm_fallback_api_key, settings
        )
        return FallbackLLM(primary, fallback, settings.llm_fallback_model)
    return primary
