"""Runs the real care-mode pipeline (mock speech) against a care app. Driven by tests/integration/pipecat-bridge.test.ts.

  python e2e_driver.py <app url> <cookie>   with a JSON list of [words, seconds to wait] on stdin; prints what was spoken.
"""
import asyncio
import json
import sys
from pathlib import Path

sys.path[:0] = [str(Path(__file__).parent), str(Path(__file__).parent.parent)]

from poc.care import CareClient  # noqa: E402
from test_care import CareCall  # noqa: E402


async def main(url: str, cookie: str, steps: list):
    client = CareClient(url, cookie)
    try:
        out = []
        language = (await client.setup())["language"]  # as the server does
        async with CareCall(client, grace=0.3, language=language) as call:
            await asyncio.sleep(0.5)
            for words, wait in steps:
                before = len(call.tts.spoken)
                await call.say(words, then=wait)
                out.append({"said": words, "heard": call.tts.spoken[before:]})
        print(json.dumps({"steps": out, "events": call.state.events}))
    finally:
        await client.close()


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1], sys.argv[2], json.loads(sys.stdin.buffer.read())))
