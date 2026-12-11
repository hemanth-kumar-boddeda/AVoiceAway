"""The real pipeline, turn strategies, guard and the app's own safety rules, with mock providers."""
import asyncio

import pytest
from pipecat.frames.frames import BotStartedSpeakingFrame, BotStoppedSpeakingFrame, EndFrame, InterruptionFrame, TTSAudioRawFrame
from pipecat.processors.frame_processor import FrameDirection, FrameProcessor
from pipecat.workers.runner import WorkerRunner

from poc.classify import Classifier
from poc.mock import REPLY, MockLLM, MockSTT, MockTTS
from poc.pipeline import IDLE_PROMPT, build
from poc.session import CAP_REACHED, State


class Speaker(FrameProcessor):
    """Stands in for transport.output(): reports when the bot starts and stops being audible."""

    def __init__(self):
        super().__init__()
        self.audible = False
        self.interruptions = 0
        self._quiet = None

    async def _stop_later(self):
        await asyncio.sleep(0.15)
        self.audible = False
        await self.broadcast_frame(BotStoppedSpeakingFrame)

    async def process_frame(self, frame, direction: FrameDirection):
        await super().process_frame(frame, direction)
        if isinstance(frame, TTSAudioRawFrame):
            if self._quiet:
                await self.cancel_task(self._quiet)
            if not self.audible:
                self.audible = True
                await self.broadcast_frame(BotStartedSpeakingFrame)
            self._quiet = self.create_task(self._stop_later())
            return
        if isinstance(frame, InterruptionFrame):
            self.interruptions += 1
            if self.audible:
                if self._quiet:
                    await self.cancel_task(self._quiet)
                    self._quiet = None
                self.audible = False
                await self.broadcast_frame(BotStoppedSpeakingFrame)
        await self.push_frame(frame, direction)


class Call:
    def __init__(self, idle_s=60.0, allow_turn=lambda: True, from_mic=False, llm=None):
        self.classify = Classifier()
        self.state = State("te-IN")
        self.stt, self.llm, self.tts, self.speaker = MockSTT(self.state if from_mic else None), llm or MockLLM(), MockTTS(), Speaker()
        self.worker, self.context = build(head=[], stt=self.stt, llm=self.llm, tts=self.tts, tail=[self.speaker],
                                          state=self.state, classify=self.classify, silence_ms=600, idle_s=idle_s, allow_turn=allow_turn)

    async def __aenter__(self):
        await self.classify.warm_up()
        runner = WorkerRunner(handle_sigint=False)
        await runner.add_workers(self.worker)
        self._run = asyncio.create_task(runner.run())
        await asyncio.sleep(0.3)
        return self

    async def __aexit__(self, *exc):
        await self.worker.queue_frame(EndFrame())
        await asyncio.wait_for(self._run, 10)
        await self.classify.close()

    def events(self, name):
        return [e for e in self.state.events if e["event"] == name]

    def user_messages(self):
        return [m["content"] for m in self.context.get_messages() if m.get("role") == "user"]

    async def say(self, text, then=0.5):
        await self.stt.say(text)
        await asyncio.sleep(then)

    async def start_talking(self):
        await self.say("ఈ రోజు బాగున్నాను", then=0.6)
        assert self.speaker.audible


async def test_a_turn_reaches_the_model_and_is_spoken():
    async with Call() as c:
        await c.say("ఈ రోజు బాగున్నాను", then=2.8)
        assert c.llm.calls == 1 and c.tts.spoken == [REPLY]
        assert c.events("first_audio")


async def test_acknowledgement_does_not_stop_the_reply_or_enter_the_context():
    async with Call() as c:
        await c.start_talking()
        await c.say("హా")
        assert c.speaker.audible and c.llm.calls == 1
        assert c.events("suppressed") and "హా" not in " ".join(c.user_messages())


async def test_stop_command_silences_the_bot_and_asks_the_model_nothing():
    async with Call() as c:
        await c.start_talking()
        await c.say("ఆగు")
        assert not c.speaker.audible and c.llm.calls == 1
        assert len(c.events("interrupt")) == 1 and c.events("paused_by_voice")


async def test_new_content_interrupts_and_gets_its_own_reply():
    async with Call() as c:
        await c.start_talking()
        await c.say("కాదు, నాకు నిద్ర రాలేదు")
        assert c.llm.calls == 2 and c.events("interrupt")


async def test_urgent_words_get_the_fixed_reply_without_the_model():
    async with Call() as c:
        await c.start_talking()
        await c.say("నాకు ఛాతీలో నొప్పిగా ఉంది", then=0.8)
        assert c.llm.calls == 1
        assert "112" in c.tts.spoken[-1] and c.events("fixed_urgent_reply")


async def test_turn_cap_stops_further_model_calls():
    async with Call(allow_turn=lambda: False) as c:
        await c.say("ఈ రోజు బాగున్నాను")
        assert c.llm.calls == 0 and c.events("turn_cap_reached")
        assert c.tts.spoken == [CAP_REACHED["te-IN"]]


async def test_one_silence_prompt_only():
    async with Call(idle_s=0.5) as c:
        await c.say("ఈ రోజు బాగున్నాను", then=5.5)
        assert c.tts.spoken == [REPLY, IDLE_PROMPT["te-IN"]]


async def test_stub_tools_do_nothing():
    from poc import tools

    registered, results = {}, []

    class LLM:
        def register_function(self, name, fn):
            registered[name] = fn

    class Params:
        function_name = "raise_family_alert"

        async def result_callback(self, value):
            results.append(value)

    tools.register(LLM(), State("te-IN"))
    await registered["raise_family_alert"](Params())
    assert results == [tools.NOT_DONE]


@pytest.mark.parametrize("over_reply", [False, True])
async def test_final_transcript_survives_arriving_right_behind_the_partial(over_reply):
    async with Call() as c:
        if over_reply:
            await c.start_talking()
        await c.stt.say("కాదు, నాకు నిద్ర రాలేదు", gap=0)
        await asyncio.sleep(1.0)
        assert "కాదు, నాకు నిద్ర రాలేదు" in c.user_messages()


async def test_only_speech_before_the_reply_starts_counts_as_a_cut_off():
    async with Call() as c:
        await c.start_talking()
        await c.say("హా")
        assert not c.events("resumed_after_endpoint")


async def test_after_a_stop_the_next_yes_is_heard_as_an_answer():
    async with Call() as c:
        await c.start_talking()
        await c.say("ఆగు", then=1.5)
        assert not c.state.busy()
        await c.say("అవును", then=0.8)
        assert "అవును" in c.user_messages() and c.llm.calls == 2
