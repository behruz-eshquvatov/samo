"""Shared helpers. Every test runs offline with mock providers and no keys."""

from __future__ import annotations

import asyncio

import pytest

from samo_ai.chat.engine import SamoEngine
from samo_ai.config import load_settings
from samo_ai.contract import UserContext

TASHKENT = {"lat": 41.3111, "lng": 69.2797}  # Amir Timur Square
SAMARKAND = {"lat": 39.6540, "lng": 66.9750}  # next to the Registan


def run(coro):
    return asyncio.run(coro)


@pytest.fixture(scope="session")
def settings():
    return load_settings({})  # all providers mock; ignores any local .env


@pytest.fixture(scope="session")
def engine(settings):
    return SamoEngine.from_settings(settings)


async def collect(engine: SamoEngine, text: str, history: list[dict] | None = None, **ctx_fields):
    ctx = UserContext(session_id="test", **ctx_fields)
    trace: dict = {}
    events = [event async for event in engine.handle_message(text, ctx, history or [], trace=trace)]
    return events, trace


def spoken(events) -> str:
    return "".join(e.text for e in events if e.type == "text_delta")
