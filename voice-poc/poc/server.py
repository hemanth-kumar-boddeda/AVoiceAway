"""Localhost-only test server: one conversation at a time, synthetic talk only, nothing saved to the care app.

  uv run python -m poc.server --mock      no provider calls, no keys read
  uv run python -m poc.server --mock --mic   same, but a voice on the phone's microphone triggers it
  uv run python -m poc.server             paid; refuses to start without VOICE_POC_PAID=approved
"""
import argparse
import asyncio
import os
import sys
import time
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from loguru import logger
from pipecat.transports.base_transport import TransportParams
from pipecat.transports.smallwebrtc.connection import SmallWebRTCConnection
from pipecat.transports.smallwebrtc.transport import SmallWebRTCTransport
from pipecat.workers.runner import WorkerRunner
from pydantic import BaseModel, Field

from poc import tools
from poc.budget import Budget
from poc.care import CareClient, CareError, apply_voice, check_url, voice_settings
from poc.classify import Classifier
from poc.pipeline import build
from poc.session import State

ROOT = Path(__file__).resolve().parent.parent
MAX_SESSION_S = 300
KEYS = ("SARVAM_API_KEY", "GEMINI_API_KEY")
# Experimental conversation behaviour (semantic waiting, thinking sounds, softer pace). Off unless VOICE_POC_NATURAL=1; care mode only.
NATURAL = os.environ.get("VOICE_POC_NATURAL") == "1"
NATURAL_SILENCE_MS = 600  # the speech service ends a turn sooner; the words decide how long Care really waits


class Offer(BaseModel):
    sdp: str = Field(max_length=20_000)
    type: Literal["offer"]
    language: Literal["te-IN", "hi-IN", "en-IN"] = "te-IN"
    silence_ms: Literal[600, 900, 1200] = 900
    mode: Literal["codemix", "transcribe"] = "codemix"


class ClientMetric(BaseModel):
    kind: Literal["heard_response_ms", "heard_interrupt_ms"]
    ms: int = Field(ge=0, le=60_000)


class ClientDiag(BaseModel):
    """What the phone's own WebRTC stack reports. No addresses are sent."""

    ice: str = Field(max_length=20)
    local: str = Field(max_length=10)
    remote: str = Field(max_length=10)
    protocol: str = Field(max_length=5)
    sent: int = Field(ge=0)
    received: int = Field(ge=0)
    lost: int
    mic_peak: float = Field(ge=0, le=4)
    bot_peak: float = Field(ge=0, le=4)
    android: bool


class Stop(BaseModel):
    pc_id: str | None = Field(default=None, max_length=100)


class Say(BaseModel):
    text: str = Field(max_length=500)


def read_keys(env_file: Path) -> dict[str, str]:
    """Only the two keys this needs; nothing else from the app's .env is loaded."""
    found = {k: os.environ.get(k, "") for k in KEYS}
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            name, _, value = line.partition("=")
            if name.strip() in KEYS and not found[name.strip()]:
                found[name.strip()] = value.strip().strip("\"'")
    return found


def create_app(*, mock: bool, port: int, mic: bool = False, keys: dict[str, str] | None = None, logs: Path = ROOT / "logs",
               care_url: str | None = None) -> FastAPI:
    care_url = check_url(care_url) if care_url else None  # unset (the default): the conversation-only prototype
    logs.mkdir(exist_ok=True)
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    classify = Classifier()
    budget = Budget(logs / ("usage-mock.json" if mock else "usage.json"))
    live: dict = {}
    closing: set = set()

    def forget(worker):
        if live.get("worker") is worker:
            for key in ("worker", "stt", "id"):
                live.pop(key, None)

    async def release():
        if "worker" in live:
            worker = live["worker"]
            await worker.cancel()
            await asyncio.wait({live["task"]}, timeout=5)
            forget(worker)
    hosts = {f"localhost:{port}", f"127.0.0.1:{port}"}

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        # A web page open in a local browser must not be able to start a paid session here.
        origin = request.headers.get("origin")
        if request.headers.get("host") not in hosts or (origin and origin.split("//")[-1] not in hosts):
            return JSONResponse({"error": "local use only"}, status_code=403)
        return await call_next(request)

    @app.get("/")
    async def page():
        return FileResponse(ROOT / "static" / "index.html", headers={"cache-control": "no-store"})

    @app.get("/api/status")
    async def status():
        state: State | None = live.get("state")
        return {"mock": mock, "care": bool(care_url), "active": "worker" in live, "session": live.get("id"), "used": budget.used, "limits": budget.limits,
                "events": state.events[-12:] if state else []}

    @app.post("/api/offer")
    async def offer(body: Offer, request: Request):
        # Only the elder's own session cookie is passed on, held in memory for this conversation and never logged.
        cookie = next((f"{n}={request.cookies[n]}" for n in ("avoiceaway_session_elder", "avoiceaway_session") if n in request.cookies), None)
        if care_url and not cookie:
            raise HTTPException(401, "Open the app on this phone and set up the elder first, then press Talk.")
        if live.get("starting"):
            raise HTTPException(409, "A conversation is still starting. Try again in a moment.")
        live["starting"] = True
        try:
            # The newest Talk wins: one tester, and a lost tab must never lock the others out.
            await release()
            return await start(body, cookie)
        finally:
            live["starting"] = False

    async def start(body: Offer, cookie: str | None):
        care, prefs, language = None, {}, body.language
        if care_url:
            care = CareClient(care_url, cookie)
            try:
                prefs = await care.preferences()  # refused unless this session is an elder's
                language = (await care.setup())["language"]
            except CareError as error:
                await care.close()
                raise HTTPException(401 if error.status in (401, 403) else 502,
                                    "The care app did not accept this session. Set up the elder in the app first." if error.status in (401, 403)
                                    else "The care app is not reachable.")
        seconds = min(MAX_SESSION_S, budget.left("stt_seconds"))
        if seconds < 10 or not budget.spend("stt_seconds", seconds):
            raise HTTPException(429, "The prototype speech budget is used up.")
        try:
            connection = SmallWebRTCConnection(ice_servers=[])
            await connection.initialize(sdp=body.sdp, type=body.type)
            natural = NATURAL and bool(care)
            silence_ms = NATURAL_SILENCE_MS if natural else body.silence_ms
            state = State(language, logs / ("events-mock.jsonl" if mock else "events.jsonl"),
                          silence_ms=silence_ms, mode=body.mode, mock=mock, care=bool(care), natural=natural)
            transport = SmallWebRTCTransport(webrtc_connection=connection,
                                             params=TransportParams(audio_in_enabled=True, audio_out_enabled=True))
            if mock:
                from poc.mock import MockLLM, MockSTT, MockTTS

                stt, llm, tts = MockSTT(state if mic else None), MockLLM(), MockTTS(seconds=6.0 if mic else 2.0)
            else:
                from poc.providers import build_services

                prompt = (ROOT / "prompts" / f"{language}.txt").read_text(encoding="utf-8")
                stt, llm, tts = build_services(sarvam_key=keys["SARVAM_API_KEY"], gemini_key=keys["GEMINI_API_KEY"],
                                               language=language, mode=body.mode, silence_ms=silence_ms,
                                               system_prompt=prompt, budget=budget, state=state,
                                               voice=voice_settings(language, prefs) if care else None)
                if not care:
                    tools.register(llm, state)
            await classify.warm_up()

            async def on_settings(processor, change):
                """"Use a man's voice", "speak slower", "speak in Hindi": the app saved it, so apply it now."""
                nonlocal prefs
                prefs = await care.preferences()
                processor.base_pace = voice_settings(state.language, prefs)["pace"]
                state.language = change.get("language") or state.language
                if not mock:
                    await apply_voice(processor, state.language, prefs, "language" in change)

            worker, _ = build(head=[transport.input()], stt=stt, llm=llm, tts=tts, tail=[transport.output()], state=state,
                              classify=classify, silence_ms=silence_ms, allow_turn=lambda: budget.spend("llm_turns", 1),
                              care=care, on_settings=on_settings, natural=natural,
                              base_pace=voice_settings(language, prefs)["pace"] if care else 1.0)

            @transport.event_handler("on_client_disconnected")
            async def gone(*_):
                await worker.cancel()

            async def run():
                started = time.monotonic()
                state.record("session_start")
                runner = WorkerRunner(handle_sigint=False)
                await runner.add_workers(worker)
                task = asyncio.create_task(runner.run())
                try:
                    done, _ = await asyncio.wait({task}, timeout=seconds)
                    if not done:
                        state.record("session_time_limit")
                        await worker.cancel()
                    await task
                finally:
                    used = min(seconds, int(time.monotonic() - started) + 1)
                    budget.refund("stt_seconds", seconds - used)
                    state.record("session_end", seconds=used)
                    forget(worker)
                    if care:
                        await care.close()
                    # Not awaited: it never returns for a peer that timed out while connecting.
                    closer = asyncio.create_task(connection.disconnect())
                    closing.add(closer)
                    closer.add_done_callback(closing.discard)

            live.update(worker=worker, state=state, stt=stt, id=connection.pc_id, task=asyncio.create_task(run()))
        except Exception:
            budget.refund("stt_seconds", seconds)
            if care:
                await care.close()
            raise
        return connection.get_answer()

    @app.post("/api/stop")
    async def stop(body: Stop | None = None):
        # A page names its own session, so a leftover tab cannot end a newer one. No name means whatever is running.
        if body is None or body.pc_id in (None, live.get("id")):
            await release()
        return {"ok": True}

    @app.post("/api/client-metric")
    async def client_metric(body: ClientMetric):
        if "state" in live:
            live["state"].record(body.kind, ms=body.ms)
        return {"ok": True}

    @app.post("/api/client-diag")
    async def client_diag(body: ClientDiag):
        if "state" in live:
            live["state"].record("phone_net", **body.model_dump())
        return {"ok": True}

    if mock:
        @app.post("/api/mock/say")
        async def say(body: Say):
            if "stt" not in live:
                raise HTTPException(409, "No conversation is running.")
            await live["stt"].say(body.text)
            return {"ok": True}

    return app


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--mock", action="store_true")
    args.add_argument("--mic", action="store_true", help="with --mock: your voice triggers the fake recogniser")
    args.add_argument("--port", type=int, default=3230)
    args = args.parse_args()
    keys, care_url = None, os.environ.get("VOICE_CARE_URL") or None
    if not args.mock:
        if os.environ.get("VOICE_POC_PAID") != "approved":
            sys.exit("Paid provider use is not approved. Use --mock, or set VOICE_POC_PAID=approved once the budget is agreed.")
        keys = read_keys(ROOT.parent / ".env")
        # In care mode the model is the app's, so only the speech key is needed here.
        missing = [k for k, v in keys.items() if not v and not (care_url and k == "GEMINI_API_KEY")]
        if missing:
            sys.exit(f"Missing: {', '.join(missing)}")
    logger.remove()
    logger.add(sys.stderr, level="INFO")  # DEBUG would print transcripts
    uvicorn.run(create_app(mock=args.mock, port=args.port, keys=keys, mic=args.mock and args.mic, care_url=care_url), host="127.0.0.1", port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
