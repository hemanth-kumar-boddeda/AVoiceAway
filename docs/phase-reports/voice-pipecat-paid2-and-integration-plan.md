# Pipecat voice: second paid test, fixes, and care integration plan (2026-12-08)

## Phase 0: what the logs show

Session: 163 s, Pixel on Wi-Fi, 900 ms endpoint, codemix, Telugu. Ended by a normal disconnect. No packets lost (8,092 of 8,093).
Checkpoint: `voice-poc/logs/keep-paid2-20261208-1727/` (events, server log, usage, code bundle; SHA256SUMS verified), tag `voice-baseline-paid2` = `f621f53`.

| Item | Evidence | Verdict |
|---|---|---|
| "హా" lets the reply continue | Heard as "ఆ.", suppressed; phone still measured reply audio about 2 s later | Passed, one sample |
| "ఆగు" stops the reply | Interrupt came from the *final* transcript; reply stopped about 1.3 s after the word ended (server estimate) | Works, misses the 300 ms target |
| Response latency (phone, end of voice to audible reply) | n=6: 2.80, 3.00, 3.06, 3.46, 3.64, 10.84 s; median 3.26 s | Misses the 1.5 s target |
| Provider recovery | One Gemini stall, retried after 6 s, answered after 10.2 s. A 503 retry and the fallback model have not happened live | Partly shown |
| Lone "ఆ" while the bot was quiet | Twice it started a new reply, once straight after "ఆగు" | Fixed below |
| Turn limit reached | Last two things said got silence | Fixed below |
| Wording | Rest advice repeated three times; "అయ్యో" for good news; bookish story Telugu; a garbled transcript was answered with advice | Prompt lines added, **not heard yet** |
| Recognition | Some finals look wrong; without audio this cannot be confirmed | Open |

Phone-side interrupt time is not usable: the one value logged (2.82 s, first session) was a reply ending by itself.
Usage for both paid sessions: 212 s speech input, 1,098 speech characters, 15 model turns, 29,293 prompt and 415 output tokens.
At published prices about ₹4–5 of Sarvam (streaming price unconfirmed); check both dashboards.
Naturalness, pronunciation and expression scores out of 10 have not been collected.

## Phase 1: changes (uncommitted; `uv run pytest -q` 74 passed, no provider calls)

- A lone hesitation sound ("ఆ", "ఊ", "హ్మ్") is ignored unless the bot asked a question. "అవును", "హా", "సరే", "yes" still count.
- At the turn limit the bot says so.
- A stalled Gemini request is retried after 3.5 s, not 6 s.
- Four Telugu prompt lines (`prompts/te-IN.txt`).
- Partial transcripts heard over a reply are now logged, to show why "ఆగు" waited for the final.

Voice, speakers, pace, endpoint and transcription mode are unchanged.

Not attempted: 300 ms stop and 1.5 s replies. Stopping depends on the recogniser's text. A faster stop needs local voice detection that
pauses playback and resumes after an acknowledgement. With a 900 ms endpoint wait, 1.5 s is not reachable by tuning, and a shorter wait
cuts off slow speakers.

## Phase 2: voice preference — no new work

The app already has woman/man voice, friend/family manner, అమ్మా/నాన్నగారు address and pace (`server/voice/persona.ts`), set in
onboarding (skippable), in settings, or by speaking ("use a man's voice"). Granddaughter/grandson/daughter/son personas are **not
recommended**: they invite the "pretending to be a relative" problem the prompt forbids. "Family" manner covers the warmth. The prototype
ignores these preferences (woman's voice only); passing them through belongs to integration.

## Phase 3: care integration plan (not implemented)

### Design

Every user turn goes to the app's existing `POST /api/voice/turn`. Python only listens and speaks.

```
phone ── audio ──> Pipecat ── {text, spoken:true} + elder cookie + Idempotency-Key ──> app (runVoiceTurn) ──> database
phone <── audio ── Pipecat <── reply, replyLanguage, guidance, care, alert ───────────┘
```

- No new route and no new secret. Cookies on `localhost` are shared across ports, so the page's request to Pipecat carries the elder's
  session cookie; Pipecat forwards only that cookie, in memory, never logged. The app derives household and role from it as today.
- The model inside Pipecat is removed for these turns, and so are the stub tools. One model, one safety path, no care-intent guessing in Python.
- Rejected: chat in Pipecat and only "care sentences" to the app. A missed classification would lose a record or claim one.

### Gaps that must be closed first (found in the code)

1. **Suspected emergencies are only checked for audio input** (`turn.ts:169`). Text from speech would lose the uncertain-emergency alert.
   Add `spoken: true` to the text body so it takes the same checks, including the emergency rate allowance.
2. **The prototype answers urgent words itself and tells nobody.** It must still speak the fixed 112 line at once, then post the turn so the
   family alert is raised. If the post fails, say that the family could not be told.
3. **Interrupted questions:** send `x-reply-unheard: 1` when the last reply was cut off or never played, so "yes" cannot authorise it.
4. **Split sentences:** 4 of 15 turns in testing resumed after the endpoint. A half sentence must not become a record (a negation may follow).
   Wait a short grace period before posting, and never post while the person is speaking.
5. **Interrupting during a request:** let the request finish (it may already have written), drop the audio, mark it unheard.
6. **Speech shaping:** the app prepares text for speech (`renderForSpeech`: numbers, stage directions). Return that prepared text for Pipecat to speak.

### Security boundaries

Pipecat has no database URL and no provider of care actions. It stays bound to 127.0.0.1 with its host/origin check. App URL fixed by
configuration. Consent, household scoping, medicine confirmation, deduplication, alerts and audit stay in the app. No raw audio saved.

### Affected files

| File | Change |
|---|---|
| `src/app/api/voice/turn/route.ts`, `src/server/voice/turn.ts` | `spoken` flag; speech-ready reply text |
| `voice-poc/poc/care.py` (new) | One HTTP client: post turn, retry with the same key |
| `voice-poc/poc/pipeline.py`, `session.py`, `server.py` | Replace model with the care step behind a flag; urgent, unheard, grace period |
| tests | below |

### Test matrix (mock providers, separate app instance and database, not 3000 or 3220)

| Case | Must hold |
|---|---|
| Medicine said / "no" / negation / split sentence | Written only after explicit confirmation; never from a fragment |
| "yes" after an interrupted question | Nothing authorised |
| Sharing request without consent; refusal | Nothing shared |
| Urgent and suspected urgent, app up and down | 112 line every time; one alert when up; honest line when down |
| Timeout then retry, same key | One turn, one record, one alert |
| No cookie, caregiver cookie, other household | Refused; nothing written |
| Caregiver screen after a turn | Shows it without reload |
| Latency, end of speech to audio | Measured and reported against today's 3.26 s |

### Rollback and schedule

A `VOICE_POC_CARE` flag, off by default; the existing engine stays the default for the demo. Baseline tag above; the app change is additive.
The main risk is latency: the app waits for a whole structured reply instead of streaming. Suggested go/no-go on **10 December**: all safety
rows pass and median response is no worse than the existing engine on the same phone. Otherwise demo care on the existing engine and show
Pipecat only as a conversation preview, labelled as not saving anything.
