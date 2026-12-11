"""Gemini overload: the real service class and pipeline, with only the network request faked."""
import asyncio

import pytest
from google.genai import errors, types
from pipecat.frames.frames import BotStoppedSpeakingFrame

from poc import providers, tools
from poc.budget import Budget
from poc.providers import FALLBACK_MODEL, LLM, LLM_MODEL, RECOVERY
from test_conversation import Call

ANSWER = "బాగున్నానండి."
HELLO = "ఈ రోజు బాగున్నాను"


def overloaded():
    return errors.ServerError(503, {"error": {"code": 503, "status": "UNAVAILABLE", "message": "high demand"}})


def chunk(item):
    part = types.Part(text=item) if isinstance(item, str) else item
    return types.GenerateContentResponse(candidates=[types.Candidate(content=types.Content(role="model", parts=[part]))])


class Gemini(LLM):
    """Each request takes the next step of the script: an error, or a list of chunks and errors."""

    def __init__(self, script, allow_request=lambda: True):
        super().__init__(allow_request=allow_request, api_key="not-a-key", settings=LLM.Settings(model=LLM_MODEL))
        self.script, self.models = list(script), []

    async def _stream_content(self, context):
        self.models.append(self._settings.model)
        step = self.script.pop(0)
        if isinstance(step, BaseException):
            raise step

        async def stream():
            for item in step:
                if isinstance(item, BaseException):
                    raise item
                yield chunk(item)

        return stream()


@pytest.fixture(autouse=True)
def fast_backoff(monkeypatch):
    monkeypatch.setattr(providers.LLM, "BACKOFF_S", 0.05)


def call(gemini):
    c = Call(llm=gemini)
    gemini.state = c.state
    return c


def assistant_messages(c):
    return [m.get("content") for m in c.context.get_messages() if isinstance(m, dict) and m.get("role") == "assistant"]


@pytest.mark.parametrize("error", [overloaded(), errors.ClientError(429, {"error": {"code": 429}}), TimeoutError()])
async def test_a_transient_failure_is_retried_and_answered_once(error):
    spent = []
    gemini = Gemini([error, [ANSWER]], allow_request=lambda: spent.append(1) or True)
    async with call(gemini) as c:
        await c.say(HELLO, then=3)
        assert gemini.models == [LLM_MODEL, LLM_MODEL]
        assert c.tts.spoken == [ANSWER]
        assert len(spent) == 1, "the retry must count against the limit"
        assert c.events("llm_retry") and not c.events("error")


async def test_the_fallback_model_answers_after_two_failures():
    spent = []
    gemini = Gemini([overloaded(), overloaded(), [ANSWER]], allow_request=lambda: spent.append(1) or True)
    async with call(gemini) as c:
        await c.say(HELLO, then=3)
        assert gemini.models == [LLM_MODEL, LLM_MODEL, FALLBACK_MODEL]
        assert c.tts.spoken == [ANSWER] and len(spent) == 2
        assert gemini._settings.model == LLM_MODEL, "the next turn must start on the usual model"
        first, second = (e["wait_ms"] for e in c.events("llm_retry"))
        assert 25 <= first <= 75 and 50 <= second <= 150, "exponential, with jitter"


async def test_exhausted_retries_apologise_once_and_keep_the_conversation():
    gemini = Gemini([overloaded()] * 3 + [[ANSWER]])
    async with call(gemini) as c:
        await c.say(HELLO, then=3)
        assert len(gemini.models) == 3
        assert c.tts.spoken == [RECOVERY["te-IN"]]
        assert c.events("llm_gave_up") and not c.events("error")
        assert not assistant_messages(c), "the apology is not part of the conversation"
        await c.say("మళ్ళీ చెప్తున్నాను", then=3)
        assert c.tts.spoken == [RECOVERY["te-IN"], ANSWER]
        assert c.user_messages() == [HELLO, "మళ్ళీ చెప్తున్నాను"]


async def test_a_failure_after_words_were_sent_is_not_retried():
    gemini = Gemini([[ANSWER, overloaded()], [ANSWER]])
    async with call(gemini) as c:
        await c.say(HELLO, then=3)
        assert len(gemini.models) == 1 and c.tts.spoken == [ANSWER]
        assert c.events("llm_cut_short") and not c.events("error")
        await c.say("ఇంకో విషయం", then=3)
        assert len(gemini.models) == 2 and c.tts.spoken == [ANSWER, ANSWER], "only the new reply, not the old one again"


async def test_no_retry_once_the_request_limit_is_reached():
    gemini = Gemini([overloaded(), [ANSWER]], allow_request=lambda: False)
    async with call(gemini) as c:
        await c.say(HELLO, then=3)
        assert len(gemini.models) == 1 and c.tts.spoken == [RECOVERY["te-IN"]]


async def test_a_request_error_that_will_not_pass_is_reported_not_retried():
    gemini = Gemini([errors.ClientError(403, {"error": {"code": 403}}), [ANSWER]])
    async with call(gemini) as c:
        await c.say(HELLO, then=2)
        assert len(gemini.models) == 1 and c.events("error")


async def test_speaking_during_the_wait_abandons_the_old_reply(monkeypatch):
    monkeypatch.setattr(providers.LLM, "BACKOFF_S", 1.5)
    gemini = Gemini([overloaded(), [ANSWER], [ANSWER]])
    async with call(gemini) as c:
        await c.say(HELLO, then=0.5)
        await c.say("కాదు, వేరే విషయం", then=3.5)
        assert len(gemini.models) == 2 and c.tts.spoken == [ANSWER]


async def test_no_silence_check_in_while_a_retry_is_pending(monkeypatch):
    monkeypatch.setattr(providers.LLM, "BACKOFF_S", 1.5)
    gemini = Gemini([overloaded(), [ANSWER]])
    c = Call(llm=gemini, idle_s=0.3)
    gemini.state = c.state
    async with c:
        await c.say(HELLO, then=0.4)
        await c.speaker.broadcast_frame(BotStoppedSpeakingFrame)  # a late "stopped" from earlier audio arms the silence timer
        await asyncio.sleep(0.6)
        assert not c.events("silence_prompt") and not c.tts.spoken


async def test_a_cut_off_reply_does_not_run_its_tool_and_speak_again():
    tool = types.Part(function_call=types.FunctionCall(name="raise_family_alert", args={"words": "x"}))
    gemini = Gemini([[ANSWER, tool, overloaded()], [ANSWER], [ANSWER]])
    async with call(gemini) as c:
        tools.register(gemini, c.state)
        await c.say(HELLO, then=3)
        assert len(gemini.models) == 1 and c.tts.spoken == [ANSWER] and not c.events("stub_tool")


@pytest.mark.parametrize("limit, requests", [(5, 3), (2, 2)])
async def test_every_request_comes_out_of_the_same_turn_limit(tmp_path, limit, requests):
    budget = Budget(tmp_path / "u.json", {"llm_turns": limit})
    spend = lambda: budget.spend("llm_turns", 1)
    gemini = Gemini([overloaded()] * 3, allow_request=spend)
    c = Call(llm=gemini, allow_turn=spend)
    gemini.state = c.state
    async with c:
        await c.say(HELLO, then=3)
        assert len(gemini.models) == requests and budget.used["llm_turns"] == requests
