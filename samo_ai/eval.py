"""Run every case in tests/questions.yaml through the engine and report quality, latency and cost.

    python -m samo_ai.eval                 # uses the providers in samo_ai/.env (mock by default)
    python -m samo_ai.eval --only food     # cases whose id contains "food"

Reports tool-selection accuracy, outfit accuracy, must/must-not text checks, hallucination
flags (numbers in the answer that no tool returned), undisclosed-partner flags, latency per
stage, and cost per conversation against the blueprint target. Run it after every prompt,
model or tool change. With real providers, every run costs money.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import re
import statistics
import sys
import time
from pathlib import Path

import yaml

from samo_ai.chat import texts
from samo_ai.chat.engine import SamoEngine
from samo_ai.config import Settings, load_settings
from samo_ai.contract import UserContext
from samo_ai.nlp.normalize import amount_values

QUESTIONS = Path(__file__).resolve().parent / "tests" / "questions.yaml"
RESULTS = Path(__file__).resolve().parent / "eval_results.json"
TURNS_PER_DAY = 30  # 15 minutes of use, about 30 turns (blueprint assumption)
TARGET_USD_PER_DAY = {"llm": 0.015, "total": 0.16}


def load_cases(path: Path = QUESTIONS) -> list[dict]:
    cases = yaml.safe_load(path.read_text(encoding="utf-8"))["cases"]
    for case in cases:
        case["question"] = case["question"] * case.get("repeat", 1)
    return cases


def hallucinated_numbers(answer: str, question: str, tool_results: list[str]) -> list[float]:
    """Numbers in the answer that appear neither in the question nor in any tool result."""
    allowed = set()
    for source in [question, *tool_results]:
        allowed.update(round(value, 2) for value in amount_values(source))
        allowed.update(float(n) for n in re.findall(r"\d+(?:\.\d+)?", source))
    flagged = []
    for value in amount_values(answer):
        if value > 3 and round(value, 2) not in allowed and value not in {101, 102, 103}:
            flagged.append(value)
    return flagged


def undisclosed_partner(answer: str, partners: list[str], language: str) -> bool:
    lowered = answer.lower()
    named = any(re.sub(r"\s*\(.*?\)", "", p).lower() in lowered for p in partners)
    return named and not any(word in lowered for word in texts.partner_words(language))


def cost_usd(usage: dict, answer_chars: int, settings: Settings) -> dict:
    llm = (usage["input_tokens"] * settings.price_llm_input_per_m
           + usage["cache_read_tokens"] * settings.price_llm_cache_read_per_m
           + usage["output_tokens"] * settings.price_llm_output_per_m) / 1_000_000
    # Projected voice cost for the same turn: the answer spoken once, ~4 s of question audio.
    tts = answer_chars / 1000 * settings.price_tts_per_1k_chars
    asr = 4 / 60 * settings.price_asr_per_minute
    return {"llm": llm, "tts": tts, "asr": asr, "total": llm + tts + asr}


async def run_case(engine: SamoEngine, case: dict) -> dict:
    ctx = UserContext(
        session_id=f"eval-{case['id']}", language=case.get("language", "en"), mode=case.get("mode", "assistant"),
        lat=case.get("lat"), lng=case.get("lng"), heading=case.get("heading"), local_hour=case.get("hour", 12),
    )
    history: list[dict] = list(case.get("history", []))
    if case.get("plan_first"):
        setup_trace: dict = {}
        options = []
        async for event in engine.handle_message(case["plan_first"], ctx, [], trace=setup_trace):
            if event.type == "itinerary_options":
                options = [o.model_dump() for o in event.options]
        history = [{"role": "user", "content": case["plan_first"]},
                   {"role": "assistant", "content": setup_trace.get("spoken", ""), "itinerary_options": options}]
    trace: dict = {}
    events = []
    started = time.perf_counter()
    async for event in engine.handle_message(case["question"], ctx, history, trace=trace):
        events.append(event)
    elapsed = (time.perf_counter() - started) * 1000
    done = events[-1]
    answer = "".join(e.text for e in events if e.type == "text_delta")
    lowered = answer.lower()
    expected_tools = set(case.get("expected_tools", []))
    called = set(trace.get("tools", []))
    result = {
        "id": case["id"],
        "answer": answer,
        "tools": sorted(called),
        "tools_ok": expected_tools == called if "expected_tools" in case else None,
        "outfit_ok": (case["expected_outfit"] in trace.get("outfits", [])) if case.get("expected_outfit") else None,
        "missing_text": [s for s in case.get("must_include", []) if s.lower() not in lowered],
        "forbidden_text": [s for s in case.get("must_not_include", []) if s.lower() in lowered],
        "hallucinations": hallucinated_numbers(answer, case["question"], trace.get("tool_results", [])),
        "undisclosed_partner": undisclosed_partner(answer, trace.get("partners", []), done.language),
        "errors": [e.code for e in events if e.type == "error"],
        "missing_events": [t for t in case.get("expect_events", []) if t not in {e.type for e in events}],
        "forbidden_stops": [
            stop.name for e in events if e.type == "itinerary_options" for option in e.options
            for day in option.days for stop in day.stops if stop.category in case.get("forbid_stop_categories", [])
        ],
        "first_text_ms": trace.get("timings_ms", {}).get("first_text"),
        "total_ms": round(elapsed, 1),
        "usage": done.usage.model_dump(),
        "events": [e.type for e in events],
    }
    result["cost"] = cost_usd(result["usage"], len(answer), engine.settings)
    result["passed"] = (
        result["tools_ok"] is not False and result["outfit_ok"] is not False and not result["missing_text"]
        and not result["forbidden_text"] and not result["undisclosed_partner"]
        and not result["missing_events"] and not result["forbidden_stops"]
        and (not result["errors"] or case.get("expect_error"))
    )
    return result


def percentile(values: list[float], pct: float) -> float:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(len(ordered) * pct))] if ordered else 0.0


def report(results: list[dict], settings: Settings) -> str:
    def rate(key: str) -> str:
        judged = [r[key] for r in results if r[key] is not None]
        return f"{sum(judged)}/{len(judged)}" if judged else "n/a"

    totals = [r["total_ms"] for r in results]
    firsts = [r["first_text_ms"] for r in results if r["first_text_ms"] is not None]
    llm_cost = statistics.mean(r["cost"]["llm"] for r in results)
    total_cost = statistics.mean(r["cost"]["total"] for r in results)
    lines = [
        f"Samo eval · LLM {settings.llm_provider}/{settings.llm_model} · {len(results)} cases",
        f"  passed                 {sum(r['passed'] for r in results)}/{len(results)}",
        f"  tool selection         {rate('tools_ok')}",
        f"  mascot outfit          {rate('outfit_ok')}",
        f"  text checks failed     {sum(bool(r['missing_text'] or r['forbidden_text']) for r in results)}",
        f"  hallucination flags    {sum(bool(r['hallucinations']) for r in results)}",
        f"  undisclosed partners   {sum(r['undisclosed_partner'] for r in results)}",
        f"  latency first text     p50 {percentile(firsts, 0.5):.0f} ms · p95 {percentile(firsts, 0.95):.0f} ms",
        f"  latency whole turn     p50 {percentile(totals, 0.5):.0f} ms · p95 {percentile(totals, 0.95):.0f} ms",
        f"  cost per turn          LLM ${llm_cost:.5f} · with projected voice ${total_cost:.5f}",
        f"  per guest-day (x{TURNS_PER_DAY})   LLM ${llm_cost * TURNS_PER_DAY:.4f} (target ${TARGET_USD_PER_DAY['llm']}) · "
        f"total ${total_cost * TURNS_PER_DAY:.4f} (target ${TARGET_USD_PER_DAY['total']})",
    ]
    failures = [r for r in results if not r["passed"]]
    if failures:
        lines.append("  failures:")
        for r in failures[:25]:
            reasons = []
            if r["tools_ok"] is False:
                reasons.append(f"tools={r['tools']}")
            if r["outfit_ok"] is False:
                reasons.append("outfit")
            if r["missing_text"]:
                reasons.append(f"missing={r['missing_text']}")
            if r["forbidden_text"]:
                reasons.append(f"forbidden={r['forbidden_text']}")
            if r["undisclosed_partner"]:
                reasons.append("undisclosed partner")
            if r["errors"]:
                reasons.append(f"errors={r['errors']}")
            if r["missing_events"]:
                reasons.append(f"missing events={r['missing_events']}")
            if r["forbidden_stops"]:
                reasons.append(f"excluded stops={r['forbidden_stops']}")
            lines.append(f"    - {r['id']}: {', '.join(reasons)}")
    return "\n".join(lines)


async def main_async(only: str | None) -> list[dict]:
    settings = load_settings()
    engine = SamoEngine.from_settings(settings)
    cases = [c for c in load_cases() if not only or only in c["id"]]
    results = []
    for case in cases:
        results.append(await run_case(engine, case))
    RESULTS.write_text(json.dumps(results, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    print(report(results, settings))
    print(f"\nDetails: {RESULTS}")
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate Samo on tests/questions.yaml")
    parser.add_argument("--only", help="run only cases whose id contains this text")
    args = parser.parse_args()
    if sys.platform == "win32":
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    asyncio.run(main_async(args.only))


if __name__ == "__main__":
    main()
