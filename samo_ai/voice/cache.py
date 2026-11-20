"""A small cache behind an interface, used for synthesized audio and repeated place/route lookups."""

from __future__ import annotations

import hashlib
import json
import time
from collections import OrderedDict
from typing import Any, Protocol


class Cache(Protocol):
    def get(self, key: str) -> Any | None: ...
    def set(self, key: str, value: Any, ttl_s: float | None = None) -> None: ...


def make_key(*parts: Any) -> str:
    """A stable key from any JSON-serializable parts, e.g. make_key('tts', text, lang, voice)."""
    raw = json.dumps(parts, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


class InMemoryCache:
    """LRU cache with optional per-entry expiry. Good for one process; swap for Redis later."""

    def __init__(self, max_items: int = 2048) -> None:
        self._items: OrderedDict[str, tuple[float | None, Any]] = OrderedDict()
        self._max_items = max_items
        self.hits = 0
        self.misses = 0

    def get(self, key: str) -> Any | None:
        entry = self._items.get(key)
        if entry is None:
            self.misses += 1
            return None
        expires_at, value = entry
        if expires_at is not None and expires_at < time.monotonic():
            del self._items[key]
            self.misses += 1
            return None
        self._items.move_to_end(key)
        self.hits += 1
        return value

    def set(self, key: str, value: Any, ttl_s: float | None = None) -> None:
        expires_at = time.monotonic() + ttl_s if ttl_s else None
        self._items[key] = (expires_at, value)
        self._items.move_to_end(key)
        while len(self._items) > self._max_items:
            self._items.popitem(last=False)
