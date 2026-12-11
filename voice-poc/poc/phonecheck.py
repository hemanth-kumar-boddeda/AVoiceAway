"""Pass/fail for the free phone check, from the latest session:  uv run python -m poc.phonecheck"""
import json
import sys
from pathlib import Path

from poc.mock import MockSTT


def check(rows: list[dict]) -> dict[str, bool]:
    starts = [i for i, r in enumerate(rows) if r["event"] == "session_start"]
    last = rows[starts[-1]:] if starts else []
    net = [r for r in last if r["event"] == "phone_net"]
    return {
        "ice_connected": any(r["ice"] in ("connected", "completed") for r in net),
        "microphone_reached_laptop": any(r["event"] == "mic_level" and r["peak_rms"] >= MockSTT.LOUD for r in last),
        "reply_audio_reached_phone": any(r["received"] > 0 and r["bot_peak"] > 0.01 for r in net),
        "voice_interrupted_reply": any(r["event"] == "interrupt" for r in last) and any(r["event"] == "bot_stopped" for r in last),
        "mock_providers_only": bool(last) and all(r.get("mock") is True for r in last),
    }


if __name__ == "__main__":
    path = Path("logs/events-mock.jsonl")
    rows = [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()] if path.exists() else []
    result = check(rows)
    for name, ok in result.items():
        print(f"{'PASS' if ok else 'FAIL'}  {name}")
    sys.exit(0 if all(result.values()) else 1)
