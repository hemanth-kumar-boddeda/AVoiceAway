"""Stop rule for a paid run:  uv run python -u -m poc.watch <server log>

Recovered trouble is only logged. An unrecovered error, or a second spoken apology, ends the conversation through the
server's own Stop, which returns the unused time. Nothing is killed here. Exit 0 means the conversation ended cleanly.
"""
import json
import re
import sys
import time
from pathlib import Path

import httpx

URL = "http://localhost:3230"
APOLOGY_WAIT_S = 10
SHOWN = ("session_start", "session_end", "llm_retry", "llm_cut_short", "llm_gave_up", "turn_cap_reached", "session_time_limit", "error")


def reason_to_stop(rows: list[dict], server_log: str, waited_s: float = 0) -> str | None:
    names = [r["event"] for r in rows]
    if "error" in names or re.search(r"Traceback|\| CRITICAL", server_log):
        return "unrecovered error"
    apologies = [i for i, n in enumerate(names) if n == "llm_gave_up"]
    if len(apologies) >= 2 and ("bot_stopped" in names[apologies[1]:] or waited_s >= APOLOGY_WAIT_S):
        return "second apology"
    return None


def main(server_log: Path, events: Path = Path("logs/events.jsonl")):
    read = lambda p: p.read_text(encoding="utf-8", errors="replace") if p.exists() else ""
    parse = lambda: [json.loads(x) for x in read(events).splitlines() if x.endswith("}")]
    before, shown, second_at = len(parse()), 0, None  # only this run's events count
    print("watching", flush=True)
    while True:
        rows = parse()[before:]
        for r in rows[shown:]:
            if r["event"] in SHOWN:
                print(json.dumps({k: v for k, v in r.items() if k not in ("silence_ms", "mode")}, ensure_ascii=True)[:300], flush=True)
        shown = len(rows)
        if second_at is None and sum(r["event"] == "llm_gave_up" for r in rows) >= 2:
            second_at = time.monotonic()
        reason = reason_to_stop(rows, read(server_log), time.monotonic() - second_at if second_at else 0)
        if reason:
            break
        time.sleep(1)
    print(f"STOPPING: {reason}", flush=True)
    httpx.post(f"{URL}/api/stop", timeout=15).raise_for_status()
    status = httpx.get(f"{URL}/api/status", timeout=5).json()
    print(f"active={status['active']} used={status['used']}", flush=True)
    sys.exit(1 if status["active"] else 0)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
