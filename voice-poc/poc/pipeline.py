"""The conversation pipeline. Providers are passed in so mocks and Sarvam/Gemini share everything else."""
from pipecat.frames.frames import TTSSpeakFrame
from pipecat.pipeline.pipeline import Pipeline
from pipecat.pipeline.worker import PipelineParams, PipelineWorker
from pipecat.processors.aggregators.llm_context import LLMContext
from pipecat.processors.aggregators.llm_response_universal import LLMContextAggregatorPair, LLMUserAggregatorParams
from pipecat.turns.user_stop import ExternalUserTurnStopStrategy
from pipecat.turns.user_turn_strategies import UserTurnStrategies

from poc.care import Care
from poc.session import FloorStrategy, Guard, Meter, State
from poc.tools import SCHEMA

IDLE_PROMPT = {"te-IN": "నేను ఇక్కడే ఉన్నాను అండి... మీకు వీలైనప్పుడు చెప్పండి.", "hi-IN": "मैं यहीं हूँ जी... जब मन हो, बताइए।",
               "en-IN": "I'm still here... take your time."}


def build(*, head, stt, llm, tts, tail, state: State, classify, silence_ms: int, idle_s: float = 12.0,
          allow_turn=lambda: True, care=None, grace_s: float = 0.5, on_settings=None,
          wait_s: float = 3.0, natural: bool = False, base_pace: float = 1.0) -> tuple[PipelineWorker, LLMContext]:
    context = LLMContext(tools=SCHEMA)
    user, assistant = LLMContextAggregatorPair(
        context,
        user_params=LLMUserAggregatorParams(
            user_turn_strategies=UserTurnStrategies(
                start=[FloorStrategy(state, classify)],
                stop=[ExternalUserTurnStopStrategy(timeout=0.3, wait_for_transcript=True)],
            ),
            user_idle_timeout=idle_s,
        ),
    )
    prompted = False

    @user.event_handler("on_user_turn_idle")
    async def on_idle(_):
        nonlocal prompted
        # one gentle check-in per silence, never a nag, and never on top of a reply that is pending or playing
        if not prompted and not state.reply_pending and not state.bot_speaking and not state.waiting:
            prompted = True
            state.record("silence_prompt")
            await user.push_frame(TTSSpeakFrame(IDLE_PROMPT[state.language]))

    @user.event_handler("on_user_turn_started")
    async def on_turn(*_):
        nonlocal prompted
        prompted = False

    # With care, the app is the only brain: no model here, so none is called twice.
    brain = [Care(state, classify, care, allow_turn, grace_s, on_settings, wait_s, natural=natural, base_pace=base_pace)] if care else [Guard(state, classify, allow_turn), llm]
    pipeline = Pipeline([*head, stt, user, *brain, tts, *tail, assistant])
    worker = PipelineWorker(
        pipeline,
        params=PipelineParams(audio_in_sample_rate=16000, audio_out_sample_rate=24000, enable_metrics=True, enable_usage_metrics=True),
        observers=[Meter(state, silence_ms)],
    )
    return worker, context
