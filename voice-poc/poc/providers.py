"""Real Sarvam and Gemini services. Constructing them is free; connecting and speaking are billed."""
import asyncio
import random
from contextlib import aclosing

import aiohttp
import httpx
from google.genai import errors
from pipecat.frames.frames import ErrorFrame, TTSSpeakFrame
from pipecat.services.google.llm import GoogleLLMService
from pipecat.services.sarvam.stt import SarvamRealtimeSTTService
from pipecat.services.sarvam.tts import SarvamTTSService
from pipecat.transcriptions.language import Language

from poc.session import KeepFinals

# Same model, default speaking pace and woman's voices as the existing engine (docker-compose.yml, SARVAM_TTS_PROFILES).
LLM_MODEL = "gemini-3.5-flash-lite"
# Stable, same "minimal" thinking and function calling; Google lists its shutdown as no earlier than May 2027.
FALLBACK_MODEL = "gemini-3.1-flash-lite"
RECOVERY = {"te-IN": "క్షమించండి అండి, ఒక్క క్షణం ఇబ్బంది వచ్చింది. మళ్ళీ ఒకసారి చెప్తారా?",
            "hi-IN": "माफ़ कीजिए जी, एक पल के लिए दिक्कत हुई। एक बार फिर कहेंगे?",
            "en-IN": "Sorry, I had a small problem just then. Could you say that once more?"}
TTS_MODEL = "bulbul:v4-flash"
VOICES = {"te-IN": "kavitha_te_conversation", "hi-IN": "ritu_hi_conversation", "en-IN": "simran_en_conversation"}


class STT(KeepFinals, SarvamRealtimeSTTService):
    pass


class TTS(SarvamTTSService):
    def __init__(self, *, budget, **kwargs):
        super().__init__(**kwargs)
        self._budget = budget

    async def run_tts(self, text: str, context_id: str):
        if not self._budget.spend("tts_chars", len(text)):
            yield ErrorFrame(error="prototype speech budget used up")
            return
        async for frame in super().run_tts(text, context_id):
            yield frame


def transient(error: Exception) -> bool:
    if isinstance(error, errors.APIError):
        return error.code in (408, 429, 500, 502, 503, 504)
    return isinstance(error, (TimeoutError, httpx.TransportError, aiohttp.ClientConnectionError, aiohttp.ClientPayloadError))


class LLM(GoogleLLMService):
    """Gemini with a bounded wait-and-retry, then the fallback model, then a spoken apology.

    Only a request that has produced nothing is re-sent, so a reply can never be spoken twice. Speaking during the wait
    cancels the whole attempt, as it does any reply. Hooks a private Pipecat method: pinned to 1.18.0 and covered by tests.
    """

    BACKOFF_S = 0.4

    def __init__(self, *, allow_request, language: str = "te-IN", state=None, **kwargs):
        super().__init__(**kwargs)
        self.state = state
        self._allow_request = allow_request
        self._language = language
        self._gave_up = False
        self._cut_short = False

    def _note(self, event: str, **data):
        if self.state:
            self.state.record(event, **data)

    async def _stream_response(self, context):
        usual = self._settings.model
        error = None
        for attempt, model in enumerate((usual, usual, FALLBACK_MODEL)):
            if attempt:
                # The first request was counted as the user's turn; every further one is counted here.
                if not self._allow_request():
                    break
                wait = self.BACKOFF_S * 2 ** (attempt - 1) * random.uniform(0.5, 1.5)
                self._note("llm_retry", model=model, status=getattr(error, "code", type(error).__name__), wait_ms=round(wait * 1000))
                await asyncio.sleep(wait)
            started = False
            try:
                self._settings.model = model
                async with aclosing(super()._stream_response(context)) as stream:
                    async for chunk in stream:
                        started = started or bool(chunk.candidates)
                        yield chunk
                return
            except Exception as e:
                if not transient(e):
                    raise
                if started:
                    self._cut_short = True
                    self._note("llm_cut_short", model=model, status=getattr(e, "code", type(e).__name__))
                    return
                error = e
            finally:
                self._settings.model = usual
        self._note("llm_gave_up", status=getattr(error, "code", type(error).__name__))
        self._gave_up = True

    async def _process_context(self, context):
        self._gave_up = self._cut_short = False
        await super()._process_context(context)
        if self._gave_up:
            await self.push_frame(TTSSpeakFrame(RECOVERY[self._language], append_to_context=False))

    async def run_function_calls(self, function_calls):
        # A tool asked for by a reply that then failed would start a follow-up, and that can say the same words again.
        if not self._cut_short:
            await super().run_function_calls(function_calls)


def build_services(*, sarvam_key: str, gemini_key: str, language: str, mode: str, silence_ms: int, system_prompt: str, budget,
                   state=None, voice: dict | None = None):
    from poc.care import apply_pace

    stt = STT(
        api_key=sarvam_key,
        sample_rate=16000,
        endpointing="vad",
        settings=SarvamRealtimeSTTService.Settings(
            model="saaras:v4", language=Language(language), mode=mode, stream_type="fast", silence_duration_ms=silence_ms
        ),
    )
    llm = LLM(
        api_key=gemini_key,
        allow_request=lambda: budget.spend("llm_turns", 1),
        language=language,
        state=state,
        stream_idle_timeout_secs=3.5,  # default is 20 s; healthy first bytes measured at 1.3 s or less
        settings=GoogleLLMService.Settings(
            model=LLM_MODEL, system_instruction=system_prompt, max_tokens=512,
            thinking=GoogleLLMService.ThinkingConfig(thinking_level="minimal"),
        ),
    )
    tts = TTS(
        budget=budget,
        api_key=sarvam_key,
        sample_rate=24000,
        settings=SarvamTTSService.Settings(
            model=(voice or {}).get("model", TTS_MODEL), voice=(voice or {}).get("voice", VOICES[language]),
            language=Language(language), min_buffer_size=30, max_chunk_length=150, **apply_pace(voice)
        ),
    )
    return stt, llm, tts
