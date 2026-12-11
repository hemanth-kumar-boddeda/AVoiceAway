"""Care mode: the app decides and writes; this side only listens and speaks."""
import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient
from pipecat.processors.frame_processor import FrameDirection
from pipecat.workers.runner import WorkerRunner

import poc.server
from poc.care import CANNOT_CONFIRM, FAILED, WAITING, CareClient, CareError, apply_voice, check_url, voice_settings
from poc.classify import Classifier
from pipecat.frames.frames import TTSAudioRawFrame, TTSStartedFrame, TTSStoppedFrame
from poc.mock import MockSTT, MockTTS, TONE
from poc.pipeline import build
from poc.server import create_app
from poc.session import State
from test_conversation import Call, Speaker
from test_server import silent_offer

URGENT = "నాకు ఛాతీలో నొప్పిగా ఉంది"


class FakeApp:
    def __init__(self, delay=0.0, fail=False, prompts=(), **reply):
        self.delay, self.fail, self.reply = delay, fail, reply
        self.posts, self.shown, self._prompts = [], [], list(prompts)

    async def turn(self, text, key, unheard, urgent=False):
        self.posts.append({"text": text, "key": key, "unheard": unheard})
        await asyncio.sleep(self.delay)
        if self.fail:
            raise CareError("down")
        return {"status": "ok", "speech": "నోట్ చేయమంటారా?", "guidance": None, "care": None, **self.reply}

    async def prompts(self):
        return self._prompts

    async def shown_prompt(self, prompt_id):
        self.shown.append(prompt_id)


class CareCall(Call):
    def __init__(self, app, grace=0.2, speak_s=None, language="te-IN", wait_s=3.0, natural=False):
        self.classify, self.state = Classifier(), State(language)
        self.stt, self.tts, self.speaker = MockSTT(), MockTTS(**({"seconds": speak_s} if speak_s else {})), Speaker()
        self.worker, self.context = build(head=[], stt=self.stt, llm=None, tts=self.tts, tail=[self.speaker], state=self.state,
                                          classify=self.classify, silence_ms=600, idle_s=60, care=app, grace_s=grace, wait_s=wait_s, natural=natural)

    async def __aenter__(self):
        await self.classify.warm_up()
        runner = WorkerRunner(handle_sigint=False)
        await runner.add_workers(self.worker)
        self._run = asyncio.create_task(runner.run())
        await asyncio.sleep(0.3)
        return self


async def test_a_turn_goes_to_the_app_once_and_its_words_are_spoken():
    app = FakeApp()
    async with CareCall(app) as c:
        await c.say("BP tablet వేసుకున్నాను", then=1.5)
        assert [p["text"] for p in app.posts] == ["BP tablet వేసుకున్నాను"] and app.posts[0]["unheard"] is False
        assert c.tts.spoken == ["నోట్ చేయమంటారా?"] and c.events("care_request")


async def test_a_sentence_split_by_a_pause_is_sent_as_one():
    app = FakeApp()
    async with CareCall(app, grace=1.0) as c:
        await c.say("BP tablet", then=0.4)
        await c.say("వేసుకోలేదు", then=2.5)
        assert [p["text"] for p in app.posts] == ["BP tablet వేసుకోలేదు"]


async def test_stop_before_the_words_are_sent_sends_nothing():
    app = FakeApp()
    async with CareCall(app, grace=1.0) as c:
        await c.say("BP tablet వేసుకున్నాను", then=0.4)
        await c.say("ఆగు", then=2.0)
        assert app.posts == [] and c.tts.spoken == []


async def test_urgent_words_are_answered_before_the_app_replies_and_sent_once():
    app = FakeApp(delay=1.5, speech="app words", guidance="fixed")
    async with CareCall(app) as c:
        await c.say(URGENT, then=0.8)
        assert "ఒకటి ఒకటి రెండు" in c.tts.spoken[0]
        await asyncio.sleep(1.5)
        assert len(c.tts.spoken) == 1 and [p["text"] for p in app.posts] == [URGENT]


async def test_urgent_words_with_the_app_down_never_claim_the_family_was_told():
    async with CareCall(FakeApp(fail=True)) as c:
        await c.say(URGENT, then=1.5)
        assert c.tts.spoken[-1] == CANNOT_CONFIRM["te-IN"] and "ఒకటి ఒకటి రెండు" in c.tts.spoken[0]


async def test_a_failed_turn_says_so():
    async with CareCall(FakeApp(fail=True)) as c:
        await c.say("BP tablet వేసుకున్నాను", then=1.5)
        assert c.tts.spoken == [FAILED["te-IN"]]


async def test_a_question_cut_off_is_reported_unheard_and_a_finished_one_is_not():
    app = FakeApp()
    async with CareCall(app, speak_s=2.0) as c:
        await c.say("BP tablet వేసుకున్నాను", then=1.0)
        assert c.speaker.audible
        await c.say("కాదు sugar tablet", then=4.0)
        assert app.posts[1]["unheard"] is True
        await c.say("అవును", then=1.0)
        assert app.posts[2]["unheard"] is False


async def test_a_reply_overtaken_by_new_words_is_not_spoken():
    app = FakeApp(delay=1.0)
    async with CareCall(app) as c:
        await c.say("BP tablet వేసుకున్నాను", then=0.6)
        await c.say("కాదు, వేసుకోలేదు", then=3.0)
        assert len(app.posts) == 2 and app.posts[1]["unheard"] is True
        assert len(c.tts.spoken) == 1


async def test_a_due_check_in_is_spoken_and_marked_shown():
    app = FakeApp(prompts=[{"id": "p1", "text": "భోజనం చేశారా అండి?"}])
    async with CareCall(app) as c:
        await asyncio.sleep(1.0)
        assert c.tts.spoken == ["భోజనం చేశారా అండి?"] and app.shown == ["p1"]


async def test_a_slow_turn_gets_one_waiting_phrase_then_the_reply():
    app = FakeApp(delay=3.0)
    async with CareCall(app, speak_s=0.4, wait_s=0.8) as c:
        await c.say("BP tablet వేసుకున్నాను", then=5.0)
        assert c.tts.spoken == [WAITING["te-IN"], "నోట్ చేయమంటారా?"] and len(app.posts) == 1


async def test_a_quick_turn_gets_no_waiting_phrase():
    app = FakeApp(delay=0.1)
    async with CareCall(app, speak_s=0.4, wait_s=1.5) as c:
        await c.say("BP tablet వేసుకున్నాను", then=2.5)
        assert c.tts.spoken == ["నోట్ చేయమంటారా?"]


async def test_finishing_the_waiting_phrase_does_not_count_as_hearing_the_question():
    app = FakeApp(delay=2.0)
    async with CareCall(app, speak_s=2.0, wait_s=0.5) as c:
        await c.say("BP tablet వేసుకున్నాను", then=4.3)  # phrase over, question playing (5.5 sat on the question's end and was flaky)
        # The scenario itself, so the timing cannot quietly stop testing it: phrase spoken first, question now playing, not yet finished.
        assert c.events("waiting_phrase") and c.speaker.audible and c.tts.spoken[-1] == "నోట్ చేయమంటారా?"
        await c.say("కాదు sugar tablet", then=0.8)
        assert app.posts[1]["unheard"] is True


async def test_a_yes_after_the_waiting_phrase_does_not_drop_the_reply():
    app = FakeApp(delay=3.0)
    async with CareCall(app, speak_s=0.4, wait_s=0.5) as c:
        await c.say("BP tablet వేసుకున్నాను", then=2.5)
        await c.say("అవును", then=3.0)
        assert len(app.posts) == 1 and c.tts.spoken[-1] == "నోట్ చేయమంటారా?"


async def test_urgent_words_during_a_slow_turn_are_answered_at_once():
    app = FakeApp(delay=4.0, guidance="fixed")
    async with CareCall(app, speak_s=1.5, wait_s=0.5) as c:
        await c.say("BP tablet వేసుకున్నాను", then=1.2)  # the waiting phrase is playing
        await c.say(URGENT, then=0.5)
        assert "112" in c.tts.spoken[-1] or "ఒకటి" in c.tts.spoken[-1]
        await asyncio.sleep(4.0)
        assert c.tts.spoken.count(WAITING["te-IN"]) == 1 and "నోట్ చేయమంటారా?" not in c.tts.spoken


async def test_after_a_failed_turn_a_yes_cannot_answer_a_question_nobody_heard():
    app = FakeApp(fail=True)
    async with CareCall(app, speak_s=0.3) as c:
        await c.say("BP tablet వేసుకున్నాను", then=1.8)
        app.fail = False
        await c.say("అవును", then=1.8)
        assert app.posts[1]["unheard"] is True
        await c.say("అవును", then=1.5)
        assert app.posts[2]["unheard"] is False


async def test_a_slow_failure_is_not_retried_but_an_urgent_one_is():
    seen = []

    async def handler(request):
        seen.append(request)
        await asyncio.sleep(0.3)
        return httpx.Response(503)

    client = CareClient("http://localhost:3101", "avoiceaway_session_elder=t", transport=httpx.MockTransport(handler),
                        backoff_s=0, retry_window_s=0.1)
    with pytest.raises(CareError):
        await client.turn("hi", "key-12345678", unheard=False)
    assert len(seen) == 1
    with pytest.raises(CareError):
        await client.turn("hi", "key-87654321", unheard=False, urgent=True)
    assert len(seen) == 3


def answering(*statuses):
    seen = []

    def handler(request):
        seen.append(request)
        status = statuses[min(len(seen), len(statuses)) - 1]
        if status == "timeout":
            raise httpx.ReadTimeout("slow")
        return httpx.Response(status, json={"status": "ok"})

    return CareClient("http://localhost:3101", "avoiceaway_session_elder=t", transport=httpx.MockTransport(handler), backoff_s=0), seen


@pytest.mark.parametrize("first", [503, 502, 409, "timeout"])
async def test_a_retry_reuses_the_same_key(first):
    client, seen = answering(first, 200)
    await client.turn("hi", "key-12345678", unheard=True)
    assert [r.headers["idempotency-key"] for r in seen] == ["key-12345678"] * 2
    assert seen[0].headers["x-reply-unheard"] == "1" and seen[0].headers["cookie"] == "avoiceaway_session_elder=t"
    assert b'"spoken":true' in seen[0].content.replace(b" ", b"")


@pytest.mark.parametrize("status", [401, 403, 429])
async def test_a_refusal_is_not_retried(status):
    client, seen = answering(status)
    with pytest.raises(CareError):
        await client.turn("hi", "key-12345678", unheard=False)
    assert len(seen) == 1


def test_only_a_local_app_can_be_named():
    assert check_url("http://localhost:3101/") == "http://localhost:3101"
    for bad in ("https://example.com", "http://192.168.1.4:3000", "http://localhost.example.com"):
        with pytest.raises(ValueError):
            check_url(bad)


def test_saved_voice_preferences_choose_the_voice_and_pace():
    assert voice_settings("te-IN", {"voice": "female", "pace": "normal"}) == {"model": "bulbul:v4-flash", "voice": "kavitha_te_conversation", "pace": 1.0}
    assert voice_settings("te-IN", {"voice": "male", "pace": "slow"}) == {"model": "bulbul:v3", "voice": "shubh", "pace": 0.8}


def test_care_mode_refuses_a_browser_with_no_elder_session(tmp_path):
    client = TestClient(create_app(mock=True, port=3230, logs=tmp_path, care_url="http://localhost:3101"), base_url="http://localhost:3230")
    assert client.post("/api/offer", json={"sdp": "x", "type": "offer"}).status_code == 401
    assert client.get("/api/status").json()["care"] is True


async def test_the_server_starts_a_care_conversation_with_the_saved_language_and_closes_it(tmp_path, monkeypatch):
    closed = []

    class SessionApp(FakeApp):
        def __init__(self, url, cookie):
            super().__init__()
            assert cookie == "avoiceaway_session_elder=tok"  # nothing else from the browser is passed on

        async def preferences(self):
            return {"voice": "female", "pace": "normal"}

        async def setup(self):
            return {"language": "hi-IN"}

        async def close(self):
            closed.append(True)

    monkeypatch.setattr(poc.server, "CareClient", SessionApp)
    app = create_app(mock=True, port=3230, logs=tmp_path, care_url="http://localhost:3101")
    cookies = {"avoiceaway_session_elder": "tok", "something_else": "x"}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://localhost:3230", cookies=cookies) as c:
        assert (await c.post("/api/offer", json=await silent_offer())).status_code == 200
        await asyncio.sleep(0.5)
        await c.post("/api/stop")
        assert not (await c.get("/api/status")).json()["active"] and closed
    assert '"care": true' in (tmp_path / "events-mock.jsonl").read_text(encoding="utf-8")
    assert "tok" not in (tmp_path / "events-mock.jsonl").read_text(encoding="utf-8")


async def test_a_spoken_voice_change_updates_speech_and_a_language_change_updates_recognition_too():
    sent = []

    class Processor:
        async def push_frame(self, frame, direction=FrameDirection.DOWNSTREAM):
            sent.append((type(frame).__name__, frame.delta.language, direction))

    await apply_voice(Processor(), "te-IN", {"voice": "male", "pace": "slow"}, False)
    await apply_voice(Processor(), "hi-IN", {"voice": "female", "pace": "normal"}, True)
    assert [s[0] for s in sent] == ["TTSUpdateSettingsFrame", "TTSUpdateSettingsFrame", "STTUpdateSettingsFrame"]
    assert sent[2][2] == FrameDirection.UPSTREAM


class GappyTTS(MockTTS):
    """One reply of two sentences with a silence between them, longer than the speaker's own 'stopped' timer."""

    async def _speak(self, text: str):
        self.spoken.append(text)
        await self.push_frame(TTSStartedFrame())
        for gap in (False, True, False):
            for _ in range(0 if gap else 15):
                await self.push_frame(TTSAudioRawFrame(TONE, 24000, 1))
                await asyncio.sleep(0.04)
            if gap:
                await asyncio.sleep(2.2)
        await self.push_frame(TTSStoppedFrame())


async def test_a_yes_in_the_pause_between_two_sentences_of_a_question_does_not_confirm_it():
    app = FakeApp()
    call = CareCall(app)
    call.tts = GappyTTS()
    call.worker, call.context = build(head=[], stt=call.stt, llm=None, tts=call.tts, tail=[call.speaker], state=call.state,
                                      classify=call.classify, silence_ms=600, idle_s=60, care=app, grace_s=0.2, wait_s=3.0)
    async with call as c:
        await c.say("BP tablet వేసుకున్నాను", then=1.9)  # first sentence has played; the speaker has reported a stop
        await c.say("అవును", then=0.6)
        assert len(app.posts) == 1  # the "yes" was not sent as the answer
        await asyncio.sleep(2.5)  # the whole question has now played
        await c.say("అవును", then=1.5)  # after the whole question: this one counts
        assert len(app.posts) == 2 and app.posts[1]["unheard"] is False


async def test_an_acknowledgement_after_a_statement_gets_no_reply_but_a_yes_after_a_question_is_always_sent():
    app = FakeApp(speech="అవునా, బాగుంది అండి.", care={"kind": "noted"})
    async with CareCall(app, speak_s=0.4) as c:
        await c.say("ఈ రోజు పొద్దున్నే నడకకి వెళ్ళాను", then=2.0)
        assert len(app.posts) == 1
        await c.say("ఓహో", then=1.5)  # following along, not asking for a reply
        assert len(app.posts) == 1 and c.events("backchannel_ignored")
        await c.say("నిజంగా", then=1.5)  # real words always go
        assert len(app.posts) == 2
    ask = FakeApp()  # its reply is a question
    async with CareCall(ask, speak_s=0.4) as c:
        await c.say("BP tablet వేసుకున్నాను", then=2.0)
        await c.say("అవును", then=1.5)
        assert len(ask.posts) == 2 and not c.events("backchannel_ignored")


# ── Experimental natural turn-taking (VOICE_POC_NATURAL=1) ─────────────────────────────────────────────────────────

async def test_natural_a_trailing_connector_is_waited_through_but_the_default_sends_the_halves_apart():
    for natural, posts in ((True, ["BP tablet వేసుకున్నాను అప్పుడు కాదు sugar tablet"]), (False, None)):
        app = FakeApp()
        async with CareCall(app, grace=0.3, natural=natural) as c:
            await c.say("BP tablet వేసుకున్నాను అప్పుడు", then=1.0)  # 1.0 s of quiet: more than the default grace, less than a thinking pause
            await c.say("కాదు sugar tablet", then=2.5)
            if natural:
                assert [p["text"] for p in app.posts] == posts
            else:
                assert len(app.posts) == 2


async def test_natural_a_finished_sentence_does_not_wait_the_whole_grace():
    fast, slow = FakeApp(), FakeApp()
    async with CareCall(fast, grace=1.2, natural=True) as c:
        await c.say("BP tablet వేసుకున్నాను.", then=2.0)
        assert fast.posts and c.events("grace")[0]["ms"] < 600
    async with CareCall(slow, grace=1.2, natural=False) as c:
        await c.say("BP tablet వేసుకున్నాను.", then=2.5)
        assert slow.posts and c.events("grace")[0]["ms"] >= 700


async def test_natural_a_thinking_sound_is_never_an_answer_and_never_reaches_the_app():
    app = FakeApp()
    async with CareCall(app, grace=0.3, natural=True, speak_s=0.4) as c:
        await c.say("BP tablet వేసుకున్నాను", then=3.0)  # the app asks its question, which has finished playing
        await c.say("హ్మ్", then=1.0)
        assert len(app.posts) == 1 and c.events("thinking_sound")  # the open question stays open
        await c.say("అవును", then=1.5)
        assert [p["text"] for p in app.posts] == ["BP tablet వేసుకున్నాను", "అవును"] and app.posts[1]["unheard"] is False


async def test_natural_a_thinking_sound_inside_a_sentence_is_dropped_and_the_sentence_stays_whole():
    app = FakeApp()
    async with CareCall(app, grace=1.0, natural=True) as c:
        await c.say("BP tablet", then=0.3)
        await c.say("హ్మ్", then=0.3)
        await c.say("వేసుకోలేదు", then=3.5)
        assert [p["text"] for p in app.posts] == ["BP tablet వేసుకోలేదు"]


async def test_natural_soft_replies_are_a_little_slower_and_pace_returns_afterwards():
    app = FakeApp(emotion="soft", speech="అయ్యో అండి, అర్థమైంది.", care={"kind": "noted"})
    async with CareCall(app, natural=True) as c:
        await c.say("ఈ రోజు ఒంటరిగా ఉంది", then=2.0)
        app.reply["emotion"] = "joy"
        await c.say("మనవడు వచ్చాడు", then=2.0)
        assert c.tts.paces == [0.92, 1.0]


async def test_default_mode_never_touches_pace_or_thinking_sounds():
    app = FakeApp(emotion="soft", speech="అయ్యో అండి.", care={"kind": "noted"})
    async with CareCall(app) as c:
        await c.say("ఈ రోజు ఒంటరిగా ఉంది", then=2.0)
        assert c.tts.paces == []


async def test_default_a_thinking_sound_between_the_halves_of_a_sentence_does_not_lose_the_first_half():
    app = FakeApp()
    async with CareCall(app, grace=1.0) as c:
        await c.say("BP tablet", then=0.3)
        await c.say("హ్మ్", then=0.3)
        await c.say("వేసుకోలేదు", then=3.5)
        assert len(app.posts) == 1 and "BP tablet" in app.posts[0]["text"] and "వేసుకోలేదు" in app.posts[0]["text"]


async def test_after_an_ignored_acknowledgement_the_next_answer_is_not_treated_as_talking_over_a_reply():
    app = FakeApp(speech="అవునా, బాగుంది అండి.", care={"kind": "noted"})
    async with CareCall(app, speak_s=0.4) as c:
        await c.say("ఈ రోజు పొద్దున్నే నడకకి వెళ్ళాను", then=3.0)
        await c.say("ఓహో", then=1.0)
        assert c.events("backchannel_ignored") and c.state.reply_pending is False
