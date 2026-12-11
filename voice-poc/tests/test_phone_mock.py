"""The microphone-driven mock used for the free phone check: loudness only, no recognition, no network."""
import array

from fastapi.testclient import TestClient
from pipecat.frames.frames import InputAudioRawFrame

from poc.server import create_app
from test_conversation import Call


def audio(level: int) -> InputAudioRawFrame:
    return InputAudioRawFrame(array.array("h", [level, -level] * 160).tobytes(), 16000, 1)  # 20 ms


async def hear(call, level, ms):
    import asyncio

    for _ in range(ms // 20):
        await call.worker.queue_frame(audio(level))
        await asyncio.sleep(0.02)


async def test_voice_on_the_mic_starts_a_reply_and_voice_during_it_stops_it():
    async with Call(from_mic=True) as c:
        await hear(c, 4000, 400)
        await hear(c, 0, 900)
        assert c.llm.calls == 1 and c.speaker.audible
        await hear(c, 4000, 400)
        await hear(c, 0, 900)
        assert not c.speaker.audible and c.llm.calls == 1
        assert c.events("interrupt") and c.events("mic_level")


async def test_room_noise_and_clicks_do_nothing():
    async with Call(from_mic=True) as c:
        await hear(c, 100, 600)
        await hear(c, 4000, 60)
        await hear(c, 100, 900)
        assert c.llm.calls == 0


def test_phone_diagnostics_accept_only_the_expected_fields(tmp_path):
    client = TestClient(create_app(mock=True, port=3230, logs=tmp_path), base_url="http://localhost:3230")
    good = {"ice": "connected", "local": "host", "remote": "host", "protocol": "udp", "sent": 5, "received": 5,
            "lost": 0, "mic_peak": 0.2, "bot_peak": 0.1, "android": True}
    assert client.post("/api/client-diag", json=good).status_code == 200
    assert client.post("/api/client-diag", json={**good, "sent": -1}).status_code == 422
    assert client.post("/api/client-diag", json={**good, "ice": "x" * 99}).status_code == 422


def test_phone_check_reads_only_the_latest_session_and_fails_what_is_missing():
    from poc.phonecheck import check

    good = [{"event": "session_start", "mock": True},
            {"event": "phone_net", "mock": True, "ice": "connected", "protocol": "udp", "sent": 9, "received": 9, "bot_peak": 0.1},
            {"event": "mic_level", "mock": True, "peak_rms": 5000},
            {"event": "interrupt", "mock": True}, {"event": "bot_stopped", "mock": True}]
    assert all(check(good).values())
    silent = good + [{"event": "session_start", "mock": True}, {"event": "mic_level", "mock": True, "peak_rms": 3}]
    assert check(silent) == {"ice_connected": False, "microphone_reached_laptop": False, "reply_audio_reached_phone": False,
                             "voice_interrupted_reply": False, "mock_providers_only": True}
    assert not check([{"event": "session_start", "mock": False}])["mock_providers_only"]
