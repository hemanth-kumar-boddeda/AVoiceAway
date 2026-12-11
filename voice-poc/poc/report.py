"""Summarise logs/events.jsonl per endpoint profile and transcription mode:  uv run python -m poc.report [file]"""
import json
import statistics
import sys
from collections import defaultdict
from pathlib import Path

TIMINGS = ("heard_response_ms", "heard_interrupt_ms", "first_audio", "stt_final", "grace", "care_request")
COUNTS = ("interrupt", "suppressed", "resumed_after_endpoint", "silence_prompt", "fixed_urgent_reply", "stub_tool", "waiting_phrase", "care_failed", "reply_dropped")


def summarise(rows: list[dict]) -> str:
    groups = defaultdict(list)
    for r in rows:
        groups[(r.get("silence_ms"), r.get("mode"))].append(r)
    out = []
    for (silence, mode), items in sorted(groups.items(), key=str):
        out.append(f"== endpoint {silence} ms, {mode}")
        values = defaultdict(list)
        usage = defaultdict(float)
        for r in items:
            if r["event"] in TIMINGS:
                values[r["event"]].append(r.get("ms", r.get("ms_after_speech_end")))
            elif r["event"] == "metric" and r["kind"].startswith("TTFB"):
                values[f"{r['source']} first byte ms"].append(round(r["value"] * 1000))
            elif r["event"] == "metric" and r["kind"] == "TTSUsageMetricsData":
                usage["tts_chars"] += r["value"]
            elif r["event"] == "metric" and r["kind"] == "LLMUsageMetricsData":
                usage["llm_prompt_tokens"] += r["value"].get("prompt_tokens", 0)
                usage["llm_completion_tokens"] += r["value"].get("completion_tokens", 0)
            elif r["event"] == "session_end":
                usage["stt_seconds"] += r["seconds"]
        for name, v in values.items():
            out.append(f"  {name}: median {round(statistics.median(v))}, max {max(v)}, n={len(v)}")
        out.append("  " + ", ".join(f"{c}={sum(r['event'] == c for r in items)}" for c in COUNTS))
        if usage:
            out.append("  usage: " + ", ".join(f"{k}={round(v)}" for k, v in usage.items()))
    return "\n".join(out) or "no events"


if __name__ == "__main__":
    path = Path(sys.argv[1] if len(sys.argv) > 1 else "logs/events.jsonl")
    print(summarise([json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []))
