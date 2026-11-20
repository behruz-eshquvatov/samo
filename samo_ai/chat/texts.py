"""Loads prompts and fixed per-language texts from `prompts/`. Prompts are never inlined in code."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

PROMPTS_DIR = Path(__file__).resolve().parent.parent / "prompts"
LANGUAGES_WITH_VOICE = {"uz", "ru", "en", "de", "fr", "zh"}


@lru_cache(maxsize=None)
def load_prompt(name: str) -> str:
    return (PROMPTS_DIR / name).read_text(encoding="utf-8")


def render(template: str, **values: object) -> str:
    """Replace {{name}} placeholders. Single braces (JSON examples) are left alone."""
    for key, value in values.items():
        template = template.replace("{{" + key + "}}", str(value))
    return template


@lru_cache(maxsize=None)
def _messages() -> dict:
    return json.loads(load_prompt("messages.json"))


def message(key: str, language: str, **values: object) -> str:
    """A fixed text in the guest's language (English when there is no translation)."""
    table = _messages()[key]
    return (table.get(language) or table["en"]).format(**values)


def follow_up(field: str, language: str) -> str:
    table = _messages()["follow_up"][field]
    return table.get(language) or table["en"]


def error_message(code: str, language: str) -> str:
    table = _messages()["errors"].get(code) or _messages()["errors"]["internal"]
    return table.get(language) or table["en"]


def partner_words(language: str) -> list[str]:
    table = _messages()["partner_words"]
    return table.get(language, []) + table["en"]
