"""Safety of the server itself: paid lock, local-only access, caps, and building the real services without connecting."""
import asyncio
import functools
import os
import subprocess
import sys
from pathlib import Path

import httpx
from aiortc import RTCConfiguration, RTCPeerConnection
from aiortc.mediastreams import AudioStreamTrack
from fastapi.testclient import TestClient

import poc.server
from poc.budget import Budget
from poc.report import summarise
from poc.server import create_app, read_keys

ROOT = Path(__file__).resolve().parent.parent


def client(tmp_path, host="localhost:3230"):
    return TestClient(create_app(mock=True, port=3230, logs=tmp_path), base_url=f"http://{host}")


def test_paid_mode_refuses_to_start_without_approval():
    env = {k: v for k, v in os.environ.items() if k != "VOICE_POC_PAID"}
    run = subprocess.run([sys.executable, "-m", "poc.server"], cwd=ROOT, env=env, capture_output=True, text=True, timeout=60)
    assert run.returncode != 0 and "not approved" in run.stderr


def test_other_hosts_and_origins_are_refused(tmp_path):
    assert client(tmp_path).get("/api/status").status_code == 200
    assert client(tmp_path, "evil.example:3230").get("/api/status").status_code == 403
    assert client(tmp_path).post("/api/stop", headers={"origin": "https://evil.example"}).status_code == 403


def test_only_known_settings_are_accepted(tmp_path):
    r = client(tmp_path).post("/api/offer", json={"sdp": "x", "type": "offer", "silence_ms": 100})
    assert r.status_code == 422


def test_budget_is_all_or_nothing_and_survives_restart(tmp_path):
    b = Budget(tmp_path / "u.json", {"tts_chars": 10})
    assert b.spend("tts_chars", 8) and not b.spend("tts_chars", 3)
    assert Budget(tmp_path / "u.json", {"tts_chars": 10}).left("tts_chars") == 2


def test_only_the_two_provider_keys_are_read(tmp_path, monkeypatch):
    monkeypatch.delenv("SARVAM_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    env = tmp_path / ".env"
    env.write_text('SARVAM_API_KEY="a"\nTWILIO_AUTH_TOKEN=secret\nGEMINI_API_KEY=b\n')
    assert read_keys(env) == {"SARVAM_API_KEY": "a", "GEMINI_API_KEY": "b"}


async def test_real_services_build_with_the_intended_settings_without_connecting(tmp_path):
    from poc.providers import build_services

    for language in ("te-IN", "hi-IN", "en-IN"):
        stt, llm, tts = build_services(sarvam_key="not-a-key", gemini_key="not-a-key", language=language, mode="codemix",
                                       silence_ms=900, system_prompt="x", budget=Budget(tmp_path / "u.json"))
        stt._sample_rate = 16000
        query = stt._query_params()
        assert query["model"] == "saaras:v4" and query["mode"] == "codemix" and query["language_code"] == language
        assert query["silence_duration_ms"] == 900 and query["endpointing"] == "vad"
        assert llm._settings.model == "gemini-3.5-flash-lite"
        assert tts._settings.model == "bulbul:v4-flash" and tts._settings.voice.endswith(("conversation", "conversational"))


def test_report_groups_by_profile():
    rows = [{"event": "heard_response_ms", "ms": 900, "silence_ms": 600, "mode": "codemix"},
            {"event": "interrupt", "silence_ms": 600, "mode": "codemix"}]
    text = summarise(rows)
    assert "600 ms, codemix" in text and "median 900" in text and "interrupt=1" in text


async def silent_offer():
    """A real offer from a peer that goes away without ever connecting."""
    pc = RTCPeerConnection(RTCConfiguration(iceServers=[]))  # default would call a public STUN server
    pc.createDataChannel("chat")
    pc.addTrack(AudioStreamTrack())
    await pc.setLocalDescription(await pc.createOffer())
    sdp = pc.localDescription.sdp
    await pc.close()
    return {"sdp": sdp, "type": "offer"}


def async_client(tmp_path):
    app = create_app(mock=True, port=3230, logs=tmp_path)
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://localhost:3230")


async def active(c):
    return (await c.get("/api/status")).json()["active"]


async def test_a_connection_that_never_completes_frees_the_session(tmp_path, monkeypatch):
    short = functools.partial(poc.server.SmallWebRTCConnection, connection_timeout_secs=1)
    monkeypatch.setattr(poc.server, "SmallWebRTCConnection", short)
    async with async_client(tmp_path) as c:
        assert (await c.post("/api/offer", json=await silent_offer())).status_code == 200
        for _ in range(100):
            await asyncio.sleep(0.1)
            if not await active(c):
                break
        assert not await active(c)


async def test_a_new_offer_replaces_a_stale_session_and_an_old_tab_cannot_stop_it(tmp_path):
    async with async_client(tmp_path) as c:
        first = (await c.post("/api/offer", json=await silent_offer())).json()
        second = await c.post("/api/offer", json=await silent_offer())
        assert second.status_code == 200
        await c.post("/api/stop", json={"pc_id": first["pc_id"]})
        assert await active(c)
        await c.post("/api/stop", json={"pc_id": second.json()["pc_id"]})
        assert not await active(c)
        assert (await c.post("/api/offer", json=await silent_offer())).status_code == 200
        await c.post("/api/stop")
        assert not await active(c)
