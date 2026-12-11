"""Stand-ins for Sarvam and Gemini. They make no network calls and emit the same frames the real services emit."""
import array
import asyncio
import math

from pipecat.frames.frames import (
    InputAudioRawFrame,
    InterimTranscriptionFrame,
    InterruptionFrame,
    LLMContextFrame,
    LLMFullResponseEndFrame,
    LLMFullResponseStartFrame,
    LLMTextFrame,
    ProposedUserStartedSpeakingFrame,
    ProposedUserStoppedSpeakingFrame,
    TranscriptionFrame,
    TTSAudioRawFrame,
    TTSSpeakFrame,
    TTSStartedFrame,
    TTSStoppedFrame,
    TTSUpdateSettingsFrame,
    TTSTextFrame,
)
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.utils.time import time_now_iso8601

from poc.session import KeepFinals

REPLY = "సరే అండి, వింటున్నాను. ఇంకా చెప్పండి."
TONE = array.array("h", (int(6000 * math.sin(2 * math.pi * 440 * i / 24000)) for i in range(960))).tobytes()  # 40 ms


class MockSTT(KeepFinals, FrameProcessor):
    """say() behaves like one utterance through Sarvam's server VAD.

    With a State, loudness on the real microphone triggers utterances (the free phone check). Nothing is recognised: voice
    during a reply stands for "ఆగు", voice otherwise for an ordinary sentence.
    """

    LOUD = 900  # RMS of 16-bit audio, about -31 dBFS; uncalibrated, the mic_level events show what the phone really delivers
    ONSET_MS, QUIET_MS = 150, 600

    def __init__(self, state=None, **kwargs):
        super().__init__(**kwargs)
        self._state = state
        self._loud = self._quiet = self._window = self._peak = 0.0
        self._words = None

    async def _listen(self, frame: InputAudioRawFrame):
        samples = array.array("h", frame.audio)
        if not samples:
            return
        rms = math.sqrt(sum(s * s for s in samples) / len(samples))
        ms = 1000 * len(samples) / frame.num_channels / frame.sample_rate
        self._window += ms
        self._peak = max(self._peak, rms)
        if self._window >= 2000 or (self._state.events and not any(e["event"] == "mic_level" for e in self._state.events) and self._window >= 200):
            self._state.record("mic_level", peak_rms=round(self._peak))
            self._window = self._peak = 0.0
        if rms >= self.LOUD:
            self._loud, self._quiet = self._loud + ms, 0
        else:
            self._quiet += ms
            if self._words is None:
                self._loud = 0
        if self._words is None and self._loud >= self.ONSET_MS:
            self._words = "ఆగు" if self._state.busy() else "ఈ రోజు బాగున్నాను"
            await self.broadcast_frame(ProposedUserStartedSpeakingFrame)
            await self.push_frame(InterimTranscriptionFrame(self._words, "elder", time_now_iso8601()))
        elif self._words is not None and self._quiet >= self.QUIET_MS:
            words, self._words, self._loud = self._words, None, 0
            await self.broadcast_frame(ProposedUserStoppedSpeakingFrame)
            await self.push_frame(TranscriptionFrame(words, "elder", time_now_iso8601()))

    async def say(self, text: str, gap: float = 0.05):
        await self.broadcast_frame(ProposedUserStartedSpeakingFrame)
        await asyncio.sleep(gap)
        await self.push_frame(InterimTranscriptionFrame(text, "elder", time_now_iso8601()))
        await asyncio.sleep(gap)
        await self.broadcast_frame(ProposedUserStoppedSpeakingFrame)
        await self.push_frame(TranscriptionFrame(text, "elder", time_now_iso8601()))

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if self._state and isinstance(frame, InputAudioRawFrame):
            await self._listen(frame)
        await self.push_frame(frame, direction)


class MockLLM(FrameProcessor):
    def __init__(self):
        super().__init__()
        self.calls = 0

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, LLMContextFrame):
            self.calls += 1
            await self.push_frame(LLMFullResponseStartFrame())
            await self.push_frame(LLMTextFrame(REPLY))
            await self.push_frame(LLMFullResponseEndFrame())
        else:
            await self.push_frame(frame, direction)


class MockTTS(FrameProcessor):
    """Two seconds of tone per reply; an interruption cancels it."""

    def __init__(self, seconds: float = 2.0):
        super().__init__()
        self._seconds = seconds
        self.spoken: list[str] = []
        self.paces: list[float] = []  # pace changes asked of the voice (a test double for TTSUpdateSettingsFrame)
        self._task = None

    async def _speak(self, text: str):
        self.spoken.append(text)
        await self.push_frame(TTSStartedFrame())
        await self.push_frame(TTSTextFrame(text, text_type="sentence"))
        for _ in range(int(self._seconds / 0.04)):
            await self.push_frame(TTSAudioRawFrame(TONE, 24000, 1))
            await asyncio.sleep(0.04)
        await self.push_frame(TTSStoppedFrame())

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, (LLMTextFrame, TTSSpeakFrame)):
            self._task = self.create_task(self._speak(frame.text))
            return
        if isinstance(frame, TTSUpdateSettingsFrame) and getattr(frame.delta, "pace", None) is not None:
            self.paces.append(frame.delta.pace)
        if isinstance(frame, InterruptionFrame) and self._task:
            await self.cancel_task(self._task)
            self._task = None
        await self.push_frame(frame, direction)
