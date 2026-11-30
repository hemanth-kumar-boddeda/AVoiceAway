# Phase 2 report — Voice

**Date:** 2026-11-27. **Branch:** `phase-2-voice` (cut from `phase-1-foundation`), **not committed**.

**Update:** live verification with real Sarvam and Gemini was done afterwards; see `phase-2-live.md`. The text below describes the state before that run.

**Status: code complete and tested without real keys. NOT verified against real Sarvam or Claude, and NOT tested with a real microphone.** No API keys were available in this session, so every provider call in the tests goes to a stub or a mocked response. Do not read the passing tests as proof that the live voice path works. See "Not verified" below.

## What was built
- **Provider adapters** (`src/server/providers/`), plain `fetch`, no AI SDK installed:
  - `sarvam.ts`: speech-to-text and text-to-speech.
  - `anthropic.ts`: one short spoken reply per turn.
  - `http.ts`: one shared error mapper (cancel, timeout, network, HTTP status → `ProviderError`; messages never contain keys or provider bodies).
  - `index.ts`: `getProviders()` never throws. A missing key becomes a `not_configured` error that names the variable.
- **Voice turn service** (`src/server/voice/turn.ts`): transcribe → load last 8 stored messages → Claude → store both turns, in one transaction. Nothing is written unless every provider call succeeded.
- **Routes:** `POST /api/voice/turn` (WAV upload or `{text}`), `GET /api/voice/tts?turn=`, `POST /api/providers/verify`.
- **Provider status:** `verified` is true only after a real call succeeded since the server started. A key being present is only "configured — connectivity not verified". The caregiver page has a "Check Sarvam and Claude connection" button.
- **Elder microphone client** (`src/app/elder/voice-panel.tsx`): record, convert to 16 kHz mono WAV in the browser, send, show transcript and reply, play the spoken reply, cancel, retry, typed fallback, clear errors for blocked or missing microphones.
- **Safety:** this phase has **no tool that can write medicine, wellness or alert records.** The prompt tells Claude it cannot save anything, must not claim to, must not diagnose or advise doses, and must send urgent situations to the Call 112 button. The elder screen repeats that AVoiceAway cannot save reports or contact family yet.

## Verified facts (read from official docs on 2026-11-27, not assumed)
| Item | Value used | Source |
|---|---|---|
| Sarvam STT | `POST https://api.sarvam.ai/speech-to-text`, header `api-subscription-key`, multipart `file`, `model=saaras:v4`, `language_code=unknown` (auto-detect), `mode=transcribe`. Response `transcript`, `language_code`, `language_probability`. Best at 16 kHz; REST endpoint is meant for audio under 30 s. | docs.sarvam.ai speech-to-text |
| Sarvam TTS | `POST https://api.sarvam.ai/text-to-speech`, JSON `text` (max 2,500 chars), `language_code`, `model=bulbul:v3`, `speaker` (default `shubh`), `output_audio_codec=wav`. Response `audios[]` base64 WAV. The field is `language_code`, **not** `target_language_code`. | docs.sarvam.ai text-to-speech |
| Claude model | `claude-haiku-5-5` (also `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-fable-5-2`) | platform.claude.com models overview |
| Claude request | `output_config.effort` (not a top-level `effort`); Haiku 5.5 accepts `thinking: {type: "disabled"}` only at `high` effort or below; omit `temperature`, `top_p`, `top_k`. Used: effort `low`, thinking disabled. | effort and thinking docs, Haiku 5.5 page |
| `anthropic-version` | `2026-10-21` (taken from the official cURL example in the effort docs) | effort docs |

## Commands and observed results
| Command | Result |
|---|---|
| Tests written first | `npm run test:unit` failed with `Cannot find package` for each new module (red) |
| `npm run typecheck` / `npm run lint` | exit 0 / exit 0 |
| `npm run build` | exit 0 |
| `npm run test:unit` | 8 files, **47 passed** |
| `npm run test:integration` | 4 files, **37 passed** |
| `PLAYWRIGHT_CHANNEL=msedge npm run test:e2e` | **11 passed** (4 from Phase 1 plus 7 new) |
| Docker: `docker compose -p avoiceaway-verify up -d --build`, keyless | app `healthy`, `migrations up to date (71 ms)`, `/api/health` shows both keys "key not set" |
| Docker keyless `POST /api/voice/turn` (elder, text) | `503 {"error":{"code":"provider_not_configured","message":"ANTHROPIC_API_KEY not set"}}`; 0 rows in `conversation_turns` |
| Docker keyless `GET /api/voice/tts` | `503 … "SARVAM_API_KEY not set"` |
| e2e against the Docker stack (`E2E_BASE_URL`) | 4 passed, 7 voice-UI tests skipped by design (they need a placeholder-key server) |
| Secret scan of untracked files | no matches |

### What the tests prove
- **Adapters (stubbed `fetch`):** the exact request shapes above: URLs, auth headers, fields, model ids. 401/403/400 map to `rejected`, 429/5xx to `unavailable`. Errors never contain the key. Caller abort maps to `aborted`. The 2,500-character TTS limit is enforced before any call.
- **Turn service (real Postgres, stub providers):**
  - Both turns are stored, with language and timings, and no audio.
  - Typed text skips speech-to-text.
  - A retried idempotency key replays the stored reply and calls no provider.
  - Keys are scoped per elder, so another household can reuse the same key.
  - Silence gives a fixed "didn't hear" message and stores nothing.
  - An unsupported detected language falls back to the household language.
  - Claude gets the last 8 messages, oldest first.
  - A provider failure stores nothing, so a retry with the same key works.
  - Caregivers are refused.
  - The hourly limit applies, and replays don't spend it.
  - Speech is fetched only for the elder's own reply.
- **Verification state:** a key alone is never "verified". A stale success can't override a removed key.
- **Browser (fake microphone, mocked `/api/voice/*`):**
  - Recording is uploaded as a valid 16 kHz mono 16-bit WAV with an idempotency key.
  - Transcript, reply and a speech request appear.
  - A failed send shows the server's message, and "Try again" reuses the same key.
  - Cancel aborts the request and shows no reply.
  - A blocked microphone explains itself, and typing still works.
  - Silence shows the "didn't hear" message.
  - The API rejects a missing key, empty text, over-long text, non-WAV and over-30-second audio before calling any provider.

## Not verified (honest gaps)
1. **No real Sarvam or Claude call has been made.** The request shapes follow the docs but are unproven against the live services. In particular:
   - the `anthropic-version` value, copied from a docs example;
   - that `saaras:v4` with `mode=transcribe` handles romanized Tenglish/Hinglish well (the `codemix` and `translit` modes may suit better);
   - whether `shubh` is a good voice for Telugu (the docs don't restrict speakers by language; `SARVAM_TTS_SPEAKER` can change it);
   - how well Sarvam auto-detects language on short utterances.
2. **No real microphone test.** Only Chromium's fake test tone was used, on Edge, desktop emulating a Pixel 7. Not tested on Safari/iOS, or on a real Android phone.
3. **No latency measurement.** The 3 s target for routine responses is unmeasured. Per-stage timings (`stt`, `llm`) are stored in `conversation_turns.latency_ms`; TTS time is not stored.
4. **No multilingual accuracy numbers.** The 30-utterance evaluation belongs to Phase 7 and needs keys.
5. **Playback after the reply** was only tested with a silent WAV, so it proves the request and the audio element start, not audible output.

### How to run the real checks (needs your keys; never paste them into chat)
1. Put the keys in a local `.env` (git-ignored): `ANTHROPIC_API_KEY=…`, `SARVAM_API_KEY=…`.
2. Run `npm run dev` (or `docker compose up --build`, which passes them through).
3. Start a demo, then press **Check Sarvam and Claude connection** on the caregiver page. Expect `verified <timestamp>` for both, or a safe error message.
4. Pair the elder device on a real phone over HTTPS or on `localhost`, and speak sample sentences in Telugu, Hindi, English, Tenglish and Hinglish. Record what was heard and how long each reply took.

## Known limitations
- Concurrent duplicate requests with the same key may each call the providers before one wins the database insert. Only one result is stored, but the second request costs an extra call.
- The elder reply is spoken after the text arrives, so the transcript is visible before audio starts.
- Replies are limited to about 300 tokens; Telugu text uses more tokens, so a long reply could be cut off. Not observed; unmeasured.
- Rate limits (60 turns per household per hour, `DAILY_VOICE_TURN_CAP` per day, default 500) are placeholders to tune.
- The microphone UI is temporary, per the plan. The final orb UI waits for your references.
- Voice conversation is a chat only. Medicine and wellness parsing, clarification and records start in Phase 3.
