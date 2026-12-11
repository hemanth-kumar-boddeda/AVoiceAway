"""Turn taking, the pre-model guard and measurements for one conversation."""
import json
import time
from pathlib import Path

from pipecat.frames.frames import (
    BotStartedSpeakingFrame,
    BotStoppedSpeakingFrame,
    ErrorFrame,
    InterimTranscriptionFrame,
    InterruptionFrame,
    LLMContextFrame,
    LLMTextFrame,
    MetricsFrame,
    ProposedUserStartedSpeakingFrame,
    ProposedUserStoppedSpeakingFrame,
    TranscriptionFrame,
    TTSSpeakFrame,
    TTSStartedFrame,
    TTSStoppedFrame,
)
from pipecat.observers.base_observer import BaseObserver, FramePushed
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.turns.user_start import BaseUserTurnStartStrategy

from poc.rules import content_words, decide

TTS_OPEN_MAX_S = 20.0  # safety valve: a speech stream that never reports its end stops counting as speaking after this
ECHO_TAIL_S = 0.8  # speaker audio can reach the recogniser shortly after playback ends
RESUME_WINDOW_S = 2.0  # speech resuming this soon after an endpoint counts as a cut-off
CAP_REACHED = {"te-IN": "క్షమించండి అండి, ఈ టెస్ట్ సంభాషణ పరిమితి అయిపోయింది. ఇక్కడితో ఆపుదాం.",
               "hi-IN": "माफ़ कीजिए जी, इस टेस्ट बातचीत की सीमा पूरी हो गई है। यहीं रुकते हैं।",
               "en-IN": "Sorry, this test conversation has reached its limit. Let's stop here."}


class State:
    """What is happening right now, plus the event log. One per connection."""

    def __init__(self, language: str, log_path: Path | None = None, **meta):
        self.language = language
        self.meta = meta
        self.log_path = log_path
        self.events: list[dict] = []
        self.bot_speaking = False
        self.reply_pending = False
        self.waiting = False  # the app is working on a turn: a hum must not count as a new one
        self.ack = False  # the waiting phrase is queued or playing
        self.tts_open_at = 0.0  # the voice service is still producing this reply: a gap between its sentences is not its end
        self.bot_stopped_at = 0.0
        self.bot_text = ""
        self.endpoint_at = 0.0
        self.interrupt_logged = False
        self.user_speaking = False
        self.last_voice_at = 0.0
        self.undelivered = 0  # accepted final transcripts the aggregator still holds (not yet handed to the reply step)
        self.floor = 0  # times the person has taken the floor
        self.reply: dict | None = None  # the last app reply: was it heard to the end?

    def unheard(self) -> bool:
        return bool(self.reply) and (self.reply["cut"] or not self.reply["played"])

    def record(self, event: str, **data):
        row = {"t": round(time.time(), 3), "event": event, **self.meta, **data}
        self.events.append(row)
        if self.log_path:
            with self.log_path.open("a", encoding="utf-8") as f:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")

    def tts_open(self) -> bool:
        return bool(self.tts_open_at) and time.monotonic() - self.tts_open_at < TTS_OPEN_MAX_S

    def busy(self) -> bool:
        return self.tts_open() or self.bot_speaking or self.reply_pending or self.waiting or time.monotonic() - self.bot_stopped_at < ECHO_TAIL_S


class KeepFinals:
    """Mix into the speech-to-text service. The interruption raised by a partial must not discard that same utterance's
    end and final text, which can already be queued behind it, so both are marked uninterruptible where they are born."""

    async def push_frame(self, frame, direction: FrameDirection = FrameDirection.DOWNSTREAM):
        if isinstance(frame, (TranscriptionFrame, ProposedUserStoppedSpeakingFrame)):
            frame.interruptible = False
        await super().push_frame(frame, direction)


class FloorStrategy(BaseUserTurnStartStrategy):
    """Starts a user turn (which interrupts the reply) from transcript words, per poc.rules.decide."""

    def __init__(self, state: State, classify, **kwargs):
        super().__init__(**kwargs)
        self._state = state
        self._classify = classify
        self._began_over_bot = False

    async def process_frame(self, frame):
        if isinstance(frame, ProposedUserStartedSpeakingFrame):
            self._began_over_bot = self._state.busy()
            if self._state.reply_pending and time.monotonic() - self._state.endpoint_at < RESUME_WINDOW_S:
                self._state.record("resumed_after_endpoint")
        elif isinstance(frame, (InterimTranscriptionFrame, TranscriptionFrame)):
            await self._transcript(frame.text, final=isinstance(frame, TranscriptionFrame))

    async def _transcript(self, text: str, *, final: bool):
        state = self._state
        over = state.busy() or self._began_over_bot
        # "అవును" finishing just after a question is the answer to it, not an acknowledgement.
        if over and final and not state.busy() and state.bot_text.rstrip().endswith("?"):
            over = False
        found = await self._classify(text, state.language)
        if not found["urgent"] and not found["control"] and content_words(text) and over:
            # "హా ఆగు": look for the command without the leading acknowledgement.
            found = await self._classify(" ".join(content_words(text)), state.language)
        verdict = decide(text, over_bot=over, final=final, bot_text=state.bot_text, urgent=found["urgent"], control=found["control"])
        if over and not final:
            state.record("partial_over_bot", words=text, verdict=verdict)  # shows why a stop word waited for the final
        if verdict == "take":
            if final:
                state.undelivered += 1
            state.floor += 1
            if (state.bot_speaking or state.reply_pending) and not state.interrupt_logged:
                state.interrupt_logged = True
                state.record("interrupt", words=text, final=final)
            self._began_over_bot = False
            # Nothing to cut off when the bot is quiet, and an interruption also discards whatever is queued.
            await self.report_user_turn_started(enable_interruptions=state.bot_speaking or state.reply_pending)
        else:
            if final and verdict == "ignore":
                state.record("suppressed", words=text)
                self._began_over_bot = False
            # A thinking sound between the halves of a sentence must not wipe the half already heard (nothing was talked over).
            if over or not state.undelivered:
                await self.trigger_reset_aggregation()


class Guard(FrameProcessor):
    """Sits before the model: stop commands get silence, urgent words get the app's fixed reply, and the turn cap holds."""

    def __init__(self, state: State, classify, allow_turn=lambda: True, **kwargs):
        super().__init__(**kwargs)
        self._state = state
        self._classify = classify
        self._allow_turn = allow_turn

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, LLMContextFrame) and direction == FrameDirection.DOWNSTREAM:
            last = frame.context.get_messages()[-1]
            if isinstance(last, dict) and last.get("role") == "user" and isinstance(last.get("content"), str):
                said = last["content"]
                found = await self._classify(said, self._state.language)
                if found["urgent"]:
                    self._state.record("fixed_urgent_reply")
                    await self.push_frame(TTSSpeakFrame(found["say"]))
                    return
                if found["control"] == "pause":
                    self._state.record("paused_by_voice")
                    self._state.reply_pending = False
                    return
                if not self._allow_turn():
                    self._state.record("turn_cap_reached")
                    await self.push_frame(TTSSpeakFrame(CAP_REACHED[self._state.language], append_to_context=False))
                    return
        await self.push_frame(frame, direction)


class Meter(BaseObserver):
    """Keeps State current and records timings. Frames pass many processors, so each is handled once."""

    def __init__(self, state: State, silence_ms: int):
        super().__init__()
        self._state = state
        self._silence = silence_ms / 1000
        self._seen: set[int] = set()
        self._speech_end = 0.0
        self._llm_started = False

    async def on_push_frame(self, data: FramePushed):
        frame = data.frame
        if frame.id in self._seen:
            return
        # Broadcast frames travel both ways as two objects; remember both.
        self._seen.add(frame.id)
        sibling = getattr(frame, "broadcast_sibling_id", None)
        if sibling is not None:
            if sibling in self._seen:
                return
        state, now = self._state, time.monotonic()
        if isinstance(frame, (ProposedUserStartedSpeakingFrame, ProposedUserStoppedSpeakingFrame, TranscriptionFrame, InterimTranscriptionFrame)):
            state.last_voice_at = now
        if isinstance(frame, ProposedUserStartedSpeakingFrame):
            state.user_speaking = True
        elif isinstance(frame, ProposedUserStoppedSpeakingFrame):
            state.user_speaking = False
            # Sarvam reports the end only after its silence window, so the real end of speech is about that much earlier.
            self._speech_end = now - self._silence
            state.endpoint_at = now
        elif isinstance(frame, TranscriptionFrame):
            if self._speech_end:
                state.record("stt_final", ms_after_speech_end=round((now - self._speech_end) * 1000), words=frame.text)
        elif isinstance(frame, LLMContextFrame) and (isinstance(data.destination, Guard) or data.direction == FrameDirection.UPSTREAM):
            # Only a request for a reply (a user turn, or a tool result). The assistant side also emits one after a cut-off.
            state.reply_pending = True
            state.bot_text = ""
            state.interrupt_logged = False
            self._llm_started = False
        elif isinstance(frame, (LLMTextFrame, TTSSpeakFrame)):
            if isinstance(frame, TTSSpeakFrame):
                state.reply_pending = True
                state.bot_text = frame.text
            else:
                state.bot_text += frame.text
        elif isinstance(frame, BotStartedSpeakingFrame):
            state.bot_speaking, state.reply_pending = True, False
            state.interrupt_logged = False
            if self._speech_end and not state.ack:  # latency is measured to the reply, not to the waiting phrase
                state.record("first_audio", ms_after_speech_end=round((now - self._speech_end) * 1000))
                self._speech_end = 0.0
        elif isinstance(frame, TTSStartedFrame):
            state.tts_open_at = now
        elif isinstance(frame, TTSStoppedFrame):
            state.tts_open_at = 0.0
        elif isinstance(frame, BotStoppedSpeakingFrame):
            state.bot_speaking, state.bot_stopped_at = False, now
            if state.ack:
                state.ack = False
            elif state.reply and not state.reply["cut"] and not state.tts_open():
                # Heard to the end only when the voice service has finished too: a pause between two sentences also reports "stopped".
                state.reply["played"] = True
            state.record("bot_stopped", said=state.bot_text)
        elif isinstance(frame, InterruptionFrame):
            if state.reply and (state.bot_speaking or not state.reply["played"]):
                state.reply["cut"] = True
            state.reply_pending = False
            state.tts_open_at = 0.0
            if not state.bot_speaking:
                state.ack = False  # cut before it made a sound: no end-of-speech will follow
        elif isinstance(frame, ErrorFrame):
            state.record("error", words=str(frame.error)[:200])
        elif isinstance(frame, MetricsFrame):
            for m in frame.data:
                value = getattr(m, "value", None)
                if value is None:
                    continue
                state.record("metric", kind=type(m).__name__, source=m.processor.split("#")[0],
                             value=value.model_dump() if hasattr(value, "model_dump") else value)
