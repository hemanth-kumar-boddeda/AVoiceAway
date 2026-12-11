"""Hard usage caps for paid mode, kept on disk so a restart does not reset them."""
import json
import os
from pathlib import Path

DEFAULTS = {"stt_seconds": 1200, "tts_chars": 8000, "llm_turns": 100}


class Budget:
    def __init__(self, path: Path, limits: dict | None = None):
        self.path = path
        self.limits = limits or {k: int(os.environ.get(f"POC_MAX_{k.upper()}", v)) for k, v in DEFAULTS.items()}
        self.used = {k: 0 for k in self.limits}
        if path.exists():  # a damaged file raises: better to stop than to silently start from zero
            self.used.update(json.loads(path.read_text()))

    def left(self, kind: str) -> int:
        return max(0, self.limits[kind] - self.used[kind])

    def spend(self, kind: str, amount: int) -> bool:
        """All or nothing, charged before the provider is called."""
        if amount > self.left(kind):
            return False
        self.used[kind] += amount
        self.path.write_text(json.dumps(self.used))
        return True

    def refund(self, kind: str, amount: int):
        self.used[kind] = max(0, self.used[kind] - amount)
        self.path.write_text(json.dumps(self.used))
