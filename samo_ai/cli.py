"""Chat with Samo in the terminal.

    python -m samo_ai.cli                       # mock providers, no keys needed
    python -m samo_ai.cli --mode onboarding --lat 39.6547 --lng 66.9758

It behaves like the backend: it keeps the history and the profile between turns and passes
them back in. Commands: /mode <assistant|onboarding|translator>, /lang <code>,
/loc <lat> <lng>, /heading <deg>, /hour <0-23>, /events, /reset, /quit.
"""

from __future__ import annotations

import argparse
import asyncio
import logging
import sys
import uuid
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from samo_ai.chat.engine import SamoEngine
from samo_ai.config import ConfigError, load_settings
from samo_ai.contract import Profile, UserContext

DIM, BOLD, RESET = "\033[2m", "\033[1m", "\033[0m"


def tashkent_hour() -> int:
    try:
        return datetime.now(ZoneInfo("Asia/Tashkent")).hour
    except Exception:  # tzdata missing on some Windows installs; Tashkent is UTC+5 all year
        return (datetime.now(timezone.utc).hour + 5) % 24


def describe(event) -> str | None:
    kind = event.type
    if kind == "mascot":
        return f"[mascot {event.time_of_day} · {event.emotion} · {event.outfit}]"
    if kind == "places":
        names = ", ".join(f"{p.name}{' (sponsored)' if p.sponsored else ''}" for p in event.items)
        return f"[places: {names}]"
    if kind == "map_action":
        return f"[map: {event.action} {event.place_ids or ''}{' partner=' + event.partner_highlight_id if event.partner_highlight_id else ''}]"
    if kind == "itinerary_options":
        lines = []
        for option in event.options:
            lines.append(f"[plan {option.id}: {option.title}, ~${option.estimated_cost_usd}]")
            for day in option.days:
                lines.append(f"    day {day.day} ({day.city}): " + " → ".join(s.name for s in day.stops))
        return "\n".join(lines)
    if kind == "profile":
        return f"[profile {event.fields} missing={event.missing}]"
    if kind == "translation":
        flag = " ⚠ numbers changed, check both" if event.uncertain else ""
        return f"[translation {event.source_lang}→{event.target_lang}: {event.target_text}{flag}]"
    if kind == "error":
        return f"[error {event.code}] {event.message}"
    if kind == "done":
        u = event.usage
        return f"[done {event.language} · tokens {u.input_tokens}/{u.output_tokens} · {event.timings_ms}]"
    return None


async def chat(args: argparse.Namespace) -> None:
    settings = load_settings()
    engine = SamoEngine.from_settings(settings)
    ctx = UserContext(session_id=str(uuid.uuid4()), language=args.lang, mode=args.mode, lat=args.lat,
                      lng=args.lng, heading=args.heading, local_hour=args.hour if args.hour is not None else tashkent_hour())
    history: list[dict] = []
    show_events = True
    print(f"{BOLD}Samo{RESET} (LLM: {settings.llm_provider} {settings.llm_model}). Type /quit to exit.\n")
    first = ctx.mode == "onboarding"
    while True:
        if first:
            text, first = "", False
        else:
            try:
                text = input(f"{BOLD}you>{RESET} ").strip()
            except (EOFError, KeyboardInterrupt):
                print()
                return
            if not text:
                continue
        if text.startswith("/"):
            command, *rest = text.split()
            try:
                if command == "/quit":
                    return
                if command == "/reset":
                    history.clear()
                    ctx = ctx.model_copy(update={"profile": None})
                elif command == "/mode":
                    ctx = ctx.model_copy(update={"mode": rest[0]})
                elif command == "/lang":
                    ctx = ctx.model_copy(update={"language": rest[0]})
                elif command == "/loc":
                    ctx = ctx.model_copy(update={"lat": float(rest[0]), "lng": float(rest[1])})
                elif command == "/heading":
                    ctx = ctx.model_copy(update={"heading": float(rest[0])})
                elif command == "/hour":
                    ctx = ctx.model_copy(update={"local_hour": int(rest[0])})
                elif command == "/events":
                    show_events = not show_events
                print(f"{DIM}ok: {ctx.model_dump(exclude={'session_id', 'profile'})}{RESET}")
            except (IndexError, ValueError) as error:
                print(f"{DIM}bad command: {error}{RESET}")
            continue

        print(f"{BOLD}samo>{RESET} ", end="", flush=True)
        answer: list[str] = []
        assistant_item: dict = {"role": "assistant"}
        async for event in engine.handle_message(text, ctx, history):
            if event.type == "text_delta":
                answer.append(event.text)
                print(event.text, end="", flush=True)
                continue
            if event.type == "profile":
                ctx = ctx.model_copy(update={"profile": Profile.model_validate(event.fields)})
            if event.type == "itinerary_options":
                assistant_item["itinerary_options"] = [o.model_dump() for o in event.options]
            note = describe(event)
            if note and show_events:
                print(f"\n{DIM}{note}{RESET}", end="", flush=True)
        print("\n")
        if text:
            history.append({"role": "user", "content": text})
        history.append({**assistant_item, "content": "".join(answer)})


def main() -> None:
    parser = argparse.ArgumentParser(description="Chat with Samo in the terminal.")
    parser.add_argument("--mode", default="assistant", choices=["assistant", "onboarding", "translator"])
    parser.add_argument("--lang", default="en")
    parser.add_argument("--lat", type=float, default=None)
    parser.add_argument("--lng", type=float, default=None)
    parser.add_argument("--heading", type=float, default=None)
    parser.add_argument("--hour", type=int, default=None, help="Local hour in Tashkent (default: now)")
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO if args.verbose else logging.WARNING)
    if sys.platform == "win32":
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    try:
        asyncio.run(chat(args))
    except ConfigError as error:
        print(error)
        sys.exit(2)


if __name__ == "__main__":
    main()
