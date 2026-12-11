"""Care mode: every turn goes to the app's /api/voice/turn. The app decides, writes and alerts; this side only speaks."""
import asyncio
import time
import uuid
from urllib.parse import urlsplit

import httpx
from pipecat.frames.frames import LLMContextFrame, StartFrame, STTUpdateSettingsFrame, TTSSpeakFrame, TTSUpdateSettingsFrame
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.services.sarvam.stt import SarvamRealtimeSTTService
from pipecat.services.sarvam.tts import SarvamTTSService
from pipecat.transcriptions.language import Language

from poc.rules import content_words
from poc.semantic import only_thinking_sounds, without_thinking_sounds, hold_seconds
from poc.session import Guard

# App answers that leave a question open: a bare "అవును" after these is an answer and must always reach the app.
OPEN_KINDS = frozenset({"confirmation_needed", "clarify"})
THINK_S = 1.3  # after a thinking sound ("హ్మ్") the person is still composing the sentence
GENTLE_PACE = 0.92  # the app's own factor for soft and calm replies (situation.ts); Sarvam bulbul supports pace, pitch, loudness, temperature, no emotion tags

FAILED = {"te-IN": "క్షమించండి అండి, అది పూర్తయిందో లేదో చెప్పలేను. కాసేపాగి మళ్ళీ చెప్తారా?",
          "hi-IN": "माफ़ कीजिए जी, वह हुआ या नहीं, पक्का नहीं कह सकते। थोड़ी देर में फिर कहेंगे?",
          "en-IN": "Sorry, I can't confirm that went through. Could you say it again in a moment?"}
CANNOT_CONFIRM = {"te-IN": "మీ కుటుంబానికి సమాచారం వెళ్ళిందని చెప్పలేను అండి. మీరే వాళ్ళకి ఫోన్ చేయండి.",
                  "hi-IN": "आपके परिवार तक खबर पहुँची, यह पक्का नहीं कह सकते। आप खुद उन्हें फ़ोन कीजिए।",
                  "en-IN": "I can't confirm your family has been told. Please phone them yourself."}
WAITING = {"te-IN": "ఒక్క క్షణం అండి...", "hi-IN": "एक पल जी...", "en-IN": "One moment..."}
ACK_MAX_S = 3.0  # if the waiting phrase produces no sound, the reply stops waiting for it after this
# The app's SARVAM_TTS_PROFILES defaults (docker-compose.yml) and PACE_FACTOR (persona.ts).
FEMALE = {"te-IN": ("bulbul:v4-flash", "kavitha_te_conversation"), "hi-IN": ("bulbul:v4-flash", "ritu_hi_conversation"),
          "en-IN": ("bulbul:v4-flash", "simran_en_conversation")}
MALE = {"te-IN": ("bulbul:v3", "shubh"), "hi-IN": ("bulbul:v4-flash", "aayan_hi_conversational"), "en-IN": ("bulbul:v3", "shubh")}
PACE = {"slow": 0.8, "normal": 1.0, "fast": 1.2}
STALE_VOICE_S = 5.0  # a missed end-of-speech signal must not hold the words forever


def voice_settings(language: str, prefs: dict) -> dict:
    model, voice = (MALE if prefs.get("voice") == "male" else FEMALE)[language]
    return {"model": model, "voice": voice, "pace": PACE.get(prefs.get("pace"), 1.0)}


def apply_pace(voice: dict | None) -> dict:
    """Left out at normal pace, so the tested default configuration is sent unchanged."""
    return {"pace": voice["pace"]} if voice and voice["pace"] != 1.0 else {}


async def apply_voice(processor, language: str, prefs: dict, language_changed: bool):
    chosen = voice_settings(language, prefs)
    await processor.push_frame(TTSUpdateSettingsFrame(delta=SarvamTTSService.Settings(**chosen, language=Language(language))))
    if language_changed:
        await processor.push_frame(
            STTUpdateSettingsFrame(delta=SarvamRealtimeSTTService.Settings(language=Language(language))), FrameDirection.UPSTREAM)


def check_url(url: str) -> str:
    """The session cookie is sent to this address, so it must be this machine."""
    parts = urlsplit(url)
    if parts.scheme != "http" or parts.hostname not in ("localhost", "127.0.0.1"):
        raise ValueError("VOICE_CARE_URL must be http://localhost:<port>")
    return f"{parts.scheme}://{parts.netloc}"


class CareError(Exception):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


class CareClient:
    def __init__(self, base_url: str, cookie: str, *, transport=None, backoff_s: float = 1.0, retry_window_s: float = 4.0):
        self._http = httpx.AsyncClient(base_url=check_url(base_url), headers={"cookie": cookie}, transport=transport,
                                       timeout=httpx.Timeout(25.0, connect=3.0), trust_env=False)
        self._backoff = backoff_s
        self._retry_window = retry_window_s

    async def _call(self, method: str, path: str, *, attempts: int = 2, retry_within: float | None = None, **kwargs) -> dict:
        began = time.monotonic()
        for attempt in range(1, attempts + 1):
            try:
                response = await self._http.request(method, path, **kwargs)
            except httpx.HTTPError as error:
                failure = CareError(type(error).__name__)
            else:
                if response.is_success:
                    return response.json()
                failure = CareError(f"HTTP {response.status_code}", response.status_code)
                if response.status_code not in (409, 500, 502, 503, 504):
                    raise failure
            if retry_within is not None and time.monotonic() - began > retry_within:
                break  # a second slow attempt would only double the silence
            if attempt < attempts:
                await asyncio.sleep(self._backoff)
        raise failure

    async def turn(self, text: str, key: str, unheard: bool, urgent: bool = False) -> dict:
        # The same key on a retry: the app answers from what it stored and never writes twice.
        headers = {"idempotency-key": key, **({"x-reply-unheard": "1"} if unheard else {})}
        # An alert keeps the long wait and always gets its retry; ordinary talk is bounded.
        limits = {} if urgent else {"retry_within": self._retry_window, "timeout": httpx.Timeout(12.0, connect=3.0)}
        return await self._call("POST", "/api/voice/turn", json={"text": text[:1000], "spoken": True}, headers=headers, **limits)

    async def preferences(self) -> dict:
        return await self._call("GET", "/api/voice/preferences")

    async def setup(self) -> dict:
        return await self._call("GET", "/api/elder/setup")

    async def prompts(self) -> list[dict]:
        return (await self._call("GET", "/api/proactive")).get("prompts", [])

    async def shown_prompt(self, prompt_id: str):
        await self._call("POST", f"/api/proactive/{prompt_id}/shown")

    async def close(self):
        await self._http.aclose()


class Care(Guard):
    """Takes the place of the model. A subclass of Guard so the meter treats its input as a request for a reply."""

    def __init__(self, state, classify, client, allow_turn=lambda: True, grace_s: float = 0.5, on_settings=None, wait_s: float = 3.0, natural: bool = False, base_pace: float = 1.0, **kwargs):
        super().__init__(state, classify, allow_turn, **kwargs)
        self._client = client
        self._grace = grace_s
        self._wait = wait_s
        self._lost = False  # a turn failed: the app may hold a question the person never heard
        self._natural = natural  # experimental: wait by the words, drop thinking sounds, soften pace for soft replies
        self.base_pace = base_pace
        self._pace = base_pace
        self._think_until = 0.0
        self._open = True  # a question may be waiting for an answer (true until the app's reply shows otherwise)
        self._on_settings = on_settings
        self._words: list[str] = []
        self._sender = None
        self._jobs: set = set()

    async def process_frame(self, frame, direction: FrameDirection):
        await FrameProcessor.process_frame(self, frame, direction)
        if isinstance(frame, LLMContextFrame) and direction == FrameDirection.DOWNSTREAM:
            last = frame.context.get_messages()[-1]
            if isinstance(last, dict) and last.get("role") == "user" and isinstance(last.get("content"), str):
                await self._heard(last["content"])
            return
        await self.push_frame(frame, direction)
        if isinstance(frame, StartFrame):
            self._spawn(self._check_in())

    def _spawn(self, coroutine):
        # Our own tasks, which an interruption does not cancel: a request that may already have written must finish.
        task = self.create_task(coroutine)
        self._jobs.add(task)
        task.add_done_callback(self._jobs.discard)
        return task

    async def _say(self, text: str):
        self._state.reply = {"played": False, "cut": False}
        await self.push_frame(TTSSpeakFrame(text, append_to_context=False))

    async def _heard(self, said: str):
        self._state.undelivered = 0
        text = " ".join([*self._words, said])
        found = await self._classify(text, self._state.language)
        if found["urgent"]:
            self._words.clear()
            self._state.record("fixed_urgent_reply")
            await self._say(found["speech"])  # first, with nothing in the way
            self._spawn(self._urgent(text))
            return
        if (await self._classify(said, self._state.language))["control"] == "pause":
            self._words.clear()
            self._state.record("paused_by_voice")
            self._state.reply_pending = False
            return
        if self._natural:
            if only_thinking_sounds(said):
                # "హ్మ్...": the person is composing a sentence, not answering. Wait for it; never send a sound as an answer.
                self._think_until = time.monotonic() + THINK_S
                self._state.record("thinking_sound", words=said)
                self._state.reply_pending = False  # no reply is coming: the next words are not "over" one
                return
            said = without_thinking_sounds(said) or said
        if self._is_acknowledgement(said):
            # "హా", "ఓహో", "ఆహా" after a statement: the person is following along, not asking for another reply.
            self._state.record("backchannel_ignored", words=said)
            self._state.reply_pending = False  # no reply is coming: the next words are not "over" one
            return
        self._words.append(said)
        if self._sender is None or self._sender.done():
            self._sender = self._spawn(self._send())

    def _is_acknowledgement(self, said: str) -> bool:
        """Only when every word is an acknowledgement, nothing is mid-sentence, the last reply was heard to its end, no turn
        failed, and the app has no question open. Any doubt sends the words, so a real "yes" is never dropped."""
        st = self._state
        return (not self._words and not self._open and not self._lost and not content_words(said)
                and bool(st.reply) and bool(st.reply["played"]) and not st.unheard())

    async def _urgent(self, text: str):
        try:
            result = await self._client.turn(text, str(uuid.uuid4()), self._state.unheard(), urgent=True)
            if result.get("guidance") != "fixed":
                raise CareError("the app did not treat this as urgent")
            alert = result.get("alert") or {}
            self._state.record("urgent_sent", family_alerted=bool(alert.get("familyAlerted")))
        except CareError as error:
            self._state.record("care_failed", words=str(error), urgent=True)
            await self._say(CANNOT_CONFIRM[self._state.language])

    def _hold(self) -> float:
        return hold_seconds(" ".join(self._words), self._grace) if self._natural else self._grace

    def _still_talking(self) -> bool:
        quiet = time.monotonic() - self._state.last_voice_at
        thinking = self._natural and time.monotonic() < self._think_until and quiet < STALE_VOICE_S
        return quiet < self._hold() or thinking or (self._state.user_speaking and quiet < STALE_VOICE_S)

    async def _send(self):
        while self._words:
            began = time.monotonic()
            # A pause is not the end: "tablet ... వేసుకోలేదు" must reach the app as one sentence.
            while self._words and self._still_talking():
                await asyncio.sleep(0.05)
            if not self._words:
                return
            self._state.record("grace", ms=round((time.monotonic() - began) * 1000))
            if not self._allow_turn():
                self._words.clear()
                self._state.record("turn_cap_reached")
                await self._say(FAILED[self._state.language])
                return
            text = " ".join(self._words)
            self._words.clear()
            floor, started = self._state.floor, time.monotonic()
            request = asyncio.ensure_future(self._client.turn(text, str(uuid.uuid4()), self._state.unheard() or self._lost))
            self._state.waiting = True
            try:
                done, _ = await asyncio.wait({request}, timeout=max(0.0, self._wait - (time.monotonic() - began)))
                if not done and self._state.floor == floor and not self._state.bot_speaking and not self._still_talking():
                    await self._please_wait()
                result = await request
                self._lost = False
            except CareError as error:
                self._lost = True
                self._state.waiting = False
                self._state.record("care_failed", words=str(error))
                if self._state.floor == floor:
                    await self._say(FAILED[self._state.language])
                continue
            finally:
                self._state.waiting = False
            care = result.get("care") or {}
            self._state.record("care_request", ms=round((time.monotonic() - started) * 1000), outcome=care.get("kind"),
                               app_llm_ms=(result.get("latencyMs") or {}).get("llm"))
            if self._state.floor != floor:
                # They spoke again while the app was working: never talk over them, and never let a later "yes" answer this.
                self._state.reply = {"played": False, "cut": True}
                self._state.record("reply_dropped")
                continue
            if (care.get("detail") or {}).get("what") == "settings" and self._on_settings:
                await self._on_settings(self, care["detail"])
            if result.get("status") != "ok":
                self._state.reply_pending = False
                continue
            speech = result["speech"]
            self._open = care.get("kind") in OPEN_KINDS or "?" in speech or "？" in speech
            if self._natural:
                await self._match_pace(result.get("emotion"))
            await self._say(speech)

    async def _match_pace(self, emotion):
        """Soft and calm replies a little slower, as the app's own engine does. Pace is a documented Sarvam voice control; the
        reply's emotion is never sent to the voice as a tag, because the voice has none."""
        wanted = round(self.base_pace * (GENTLE_PACE if emotion in ("soft", "calm") else 1.0), 3)
        if wanted != self._pace:
            self._pace = wanted
            await self.push_frame(TTSUpdateSettingsFrame(delta=SarvamTTSService.Settings(pace=wanted)))

    async def _please_wait(self):
        """Once per turn. The reply is held until this has finished, so its end is never taken for the reply being heard."""
        self._state.ack = True
        self._state.record("waiting_phrase")
        await self.push_frame(TTSSpeakFrame(WAITING[self._state.language], append_to_context=False))
        began = time.monotonic()
        while self._state.ack and time.monotonic() - began < ACK_MAX_S:
            await asyncio.sleep(0.05)
        self._state.ack = False

    async def _check_in(self):
        """Speaks a check-in the app has waiting, once, at the start of a conversation."""
        try:
            prompts = await self._client.prompts()
            if prompts and not self._words:
                await self._say(prompts[0]["text"])
                self._state.record("check_in")
                await self._client.shown_prompt(prompts[0]["id"])
        except CareError as error:
            self._state.record("care_failed", words=str(error), check_in=True)

    async def cleanup(self):
        # Let writes and alerts already under way finish before the conversation is torn down.
        if self._jobs:
            await asyncio.wait(set(self._jobs), timeout=10)
        await super().cleanup()
