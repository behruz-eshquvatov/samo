"""Mascot state: time of day, emotion and outfit.

Time of day and outfit are decided in code. Only the emotion comes from the model, as one JSON
line before the spoken answer; `MascotLineParser` strips that line so it never reaches the text
stream or TTS.
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from dataclasses import dataclass

from samo_ai.contract import Emotion, MascotEvent, Outfit, TimeOfDay
from samo_ai.nlp.router import FOOD_CATEGORIES, is_food_request

EMOTIONS: tuple[Emotion, ...] = ("idle", "happy", "thinking", "skeptical")
_SCHOLAR_TOOLS = {"get_route", "build_itinerary", "modify_itinerary", "get_landmark_info", "get_nearby_story"}


def time_of_day(local_hour: int) -> TimeOfDay:
    """'day' from 06:00 to 17:59 Tashkent time, otherwise 'night'."""
    return "day" if 6 <= local_hour < 18 else "night"


def outfit_for_tool(name: str, arguments: dict) -> Outfit:
    """Route, itinerary and landmark tools → scholar; food or café search → chef; else doppi."""
    if name in _SCHOLAR_TOOLS:
        return "scholar"
    if name == "search_places":
        text = f"{arguments.get('query', '')} {arguments.get('type', '')}"
        if arguments.get("type") in FOOD_CATEGORIES or is_food_request(text):
            return "chef"
    if name == "find_partners" and arguments.get("category") in FOOD_CATEGORIES | {"food"}:
        return "chef"
    return "doppi"


def outfit_for_tools(calls: Iterable[tuple[str, dict]]) -> Outfit:
    """The outfit for a batch of parallel tool calls: chef beats scholar beats doppi."""
    outfits = {outfit_for_tool(name, arguments) for name, arguments in calls}
    for preferred in ("chef", "scholar"):
        if preferred in outfits:
            return preferred  # type: ignore[return-value]
    return "doppi"


@dataclass
class MascotState:
    """Tracks the mascot and returns an event only when something changed."""

    time_of_day: TimeOfDay
    emotion: Emotion = "thinking"
    outfit: Outfit = "doppi"
    _last: tuple | None = None

    def event(self) -> MascotEvent:
        self._last = (self.time_of_day, self.emotion, self.outfit)
        return MascotEvent(time_of_day=self.time_of_day, emotion=self.emotion, outfit=self.outfit)

    def update(self, *, emotion: Emotion | None = None, outfit: Outfit | None = None) -> MascotEvent | None:
        if emotion:
            self.emotion = emotion
        if outfit:
            self.outfit = outfit
        if self._last == (self.time_of_day, self.emotion, self.outfit):
            return None
        return self.event()


def parse_emotion(line: str) -> Emotion | None:
    """Read {"emotion": "happy"}; anything else gives None."""
    try:
        data = json.loads(line)
    except (ValueError, TypeError):
        return None
    if isinstance(data, dict) and data.get("emotion") in EMOTIONS:
        return data["emotion"]
    return None


class MascotLineParser:
    """Separates the model's leading emotion line from the spoken text, chunk by chunk.

    feed() returns text that is safe to speak. The JSON line is never returned, even when it is
    invalid: braces must not reach TTS. If the answer does not start with "{", there is no
    mascot line and everything is passed through.
    """

    MAX_PROBE = 80

    def __init__(self) -> None:
        self._buffer = ""
        self.decided = False
        self.found = False
        self.emotion: Emotion | None = None

    def feed(self, chunk: str) -> str:
        if self.decided:
            return chunk
        self._buffer += chunk
        stripped = self._buffer.lstrip()
        if not stripped:
            return ""
        if not stripped.startswith("{"):
            return self._decide(found=False, rest=self._buffer)
        end = stripped.find("}")
        newline = stripped.find("\n")
        if end >= 0:
            self.emotion = parse_emotion(stripped[: end + 1])
            return self._decide(found=True, rest=stripped[end + 1 :].lstrip("\r\n "))
        if newline >= 0:
            self.emotion = parse_emotion(stripped[:newline])
            return self._decide(found=True, rest=stripped[newline + 1 :])
        if len(stripped) > self.MAX_PROBE:
            return self._decide(found=False, rest=self._buffer)
        return ""

    def finish(self) -> str:
        """Flush anything still held back at the end of the stream."""
        if self.decided:
            return ""
        stripped = self._buffer.lstrip()
        if stripped.startswith("{"):
            line, _, rest = stripped.partition("\n")
            self.emotion = parse_emotion(line)
            return self._decide(found=True, rest=rest)
        return self._decide(found=False, rest=self._buffer)

    def _decide(self, *, found: bool, rest: str) -> str:
        self.decided = True
        self.found = found
        self._buffer = ""
        return rest
