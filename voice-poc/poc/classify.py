"""Talks to classify.mjs (the app's own urgent and stop/pause rules) over one long-lived Node process."""
import asyncio
import json
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "classify.mjs"


class Classifier:
    def __init__(self):
        self._proc = None
        self._lock = asyncio.Lock()

    async def __call__(self, text: str, language: str) -> dict:
        async with self._lock:
            if self._proc is None or self._proc.returncode is not None:
                self._proc = await asyncio.create_subprocess_exec(
                    "node", "--no-warnings", str(SCRIPT), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE
                )
            self._proc.stdin.write((json.dumps({"text": text, "language": language}) + "\n").encode())
            await self._proc.stdin.drain()
            line = await asyncio.wait_for(self._proc.stdout.readline(), 5)
        if not line:
            raise RuntimeError("safety rule process stopped")
        return json.loads(line)

    async def warm_up(self):
        """Call before audio flows: a slow first answer lets the turn-start interruption drop the transcript queued behind it."""
        await self("", "en-IN")

    async def close(self):
        if self._proc and self._proc.returncode is None:
            self._proc.stdin.close()
            await self._proc.wait()
