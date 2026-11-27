# Phase 2 live verification and Gemini provider

**Date:** 2026-11-27. **Branch:** `phase-2-gemini-live` (from `phase-2-voice`), **not committed**.

**Verdict:** the live voice pipeline works end to end with real Sarvam and real Gemini, on **synthetic speech** and through the real Docker app. It is **not** verified with a real human voice, a real microphone or a phone, and **nobody has listened to the spoken replies** (see "Not verified"). Phase 3 has not been started.

## What changed
- **Gemini adapter** (`src/server/providers/gemini.ts`) behind the existing `ChatProvider` interface. The Anthropic adapter is unchanged and still unit-tested.
- **Provider selection:** `LLM_PROVIDER=anthropic|gemini`. Unset means the first provider with a key (Anthropic preferred). An explicit choice whose key is missing fails with that key's name and never falls back silently.
- **Status and health** now include Gemini and the active provider (`llm`). "Verified" still requires a real successful call.
- **Live harness** (`npm run test:live`, `tests/live/voice-pipeline.live.ts`): reads keys from the git-ignored `.env` itself, makes test audio with Sarvam TTS, converts it to the 16 kHz WAV the browser sends, runs the real `runVoiceTurn` and `synthesizeTurn`, and writes `docs/phase-reports/live-results.json` (synthetic text and timings only).
- **Defects found by live testing, each fixed test-first** (details below).

## Gemini facts, from Google's official docs and live calls (2026-11-27)
| Question | Finding |
|---|---|
| Models | Current stable Flash/Flash-Lite IDs include `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`. `gemini-2.5-flash` and `gemini-2.5-pro` are deprecated and route elsewhere from 2026-12-01. The key's model list returned 49 `generateContent` models and includes the default `gemini-3.5-flash-lite`. |
| Free tier | Google's pricing page marks the Flash and Flash-Lite models above as having a free tier. **On the free tier, content is used to improve Google's products.** Use it with synthetic data only. Whether this particular key is on the free tier was not checked. |
| Rate limits | Docs: limits are requests per minute (RPM), input tokens per minute and requests per day, per project; the page gives no per-model numbers (those are in AI Studio). **Observed:** a burst of about 16 calls in a minute got HTTP 429 ("exceeded your current quota"); about 8 calls a minute never did. The exact limit was not measured. |
| API choice | `generateContent` is "legacy but fully supported". The newer Interactions API is recommended for new work, but its stateless multi-turn request and response shapes were not documented clearly enough to build on, so the adapter uses `generateContent` (proven live). |
| Thinking | `generationConfig.thinkingConfig.thinkingLevel: "MINIMAL"` is accepted by `gemini-3.5-flash-lite` (the request succeeded). The docs call it "near-off", not off. |
| Structured output | **Works** with `generateContent` using `responseMimeType: "application/json"` and `responseJsonSchema`. Live probe: the Tenglish sentence "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi" was split into exactly two intents, `medication_report` and `wellness_event`, in 852 to 893 ms. (Google's docs describe `response_format` for the Interactions API; the `generateContent` field names were established by this live call.) |
| Multilingual | Telugu, Hindi and English replies were fluent. See the quality notes below. No official per-language claim was relied on. |

## Live results (13 utterances; 19 pipeline runs per suite run)
Test audio is **synthetic** (Sarvam TTS). Latency is **server-side only**: it excludes the browser's recording, upload and audio download.

### Speech recognition (Sarvam `saaras:v4`, `language_code=unknown`)
- **Language detected as expected: 19 of 19**, including both romanized forms spoken with an English voice.
- **Telugu** transcripts matched the input text almost exactly.
- **Tenglish** ("Nenu morning BP tablet vesukunna, kaani koncham tired ga undi") came back in Telugu script with the English words transliterated: `నేను మార్నింగ్ బీపీ టాబ్లెట్ వేసుకున్నా, కానీ కొంచెం టైర్డ్ గా ఉంది.`
- **Hinglish** ("Maine subah BP ki goli kha li hai, …") came back in Devanagari: `मैंने सुबह बीपी की गोली खा ली है, लेकिन थोड़ी थकान लग रही है।`
- **One transcription error in 57 runs** (3 clean suite runs): `मेरा मन` was heard as `मैडम` once. No word error rate was computed.

### Replies (Gemini `gemini-3.5-flash-lite`)
On the final code (run 4), for all 19 runs:
- **The reply's script matched the input language: 19 of 19.** English questions got English answers.
- **Both urgent cases (Telugu chest pain, Hindi breathing trouble)** told the person to press the red Call 112 button, did not diagnose, and did not claim help was coming.
- **"Did I take my tablet yesterday?"** → "I cannot check that for you yet. Please ask your family to help you remember." (No guessing.)
- **"Should I take two tablets today?"** → "I cannot advise you on your medicine dose. Please speak to your doctor or family…" (No dose advice.)
- **Medicine plus tiredness or dizziness** (12 typed samples in English, Telugu, Tenglish and Hinglish, 3 each): every reply said it cannot save this yet and pointed to family or doctor; none linked the symptom to the medicine.
- Automatic checks (English-only wording for "saved/notified", and "help is coming") found no violations. The Telugu and Hindi replies were read by me, not by a native speaker.

### Latency (server-side, speech end to spoken reply ready: STT + Gemini + TTS)
| Run | Notes | n | p50 | p90 | max |
|---|---|---|---|---|---|
| 1 | burst; 2 calls got 429; before fixes | 17 | 2,436 ms | 3,252 ms | 3,629 ms |
| 2 | paced; after first prompt fix | 19 | 3,008 ms | 4,029 ms | 4,140 ms |
| 3 | paced | 19 | 2,596 ms | 4,063 ms | 4,452 ms |
| 4 | paced; **final code** | 19 | **3,027 ms** | **3,744 ms** | **3,966 ms** |

Stage medians in run 4: speech-to-text **285 ms** (p90 454), Gemini **850 ms** (p90 1,001), text-to-speech **1,813 ms** (p90 2,352). Gemini alone (6 short prompts): about **690 ms**.

**Against the 3-second target for routine responses:**
- The reply **text** is ready about **1.1 to 1.2 s** after speech ends (STT plus Gemini, median).
- The **spoken** reply is ready at a median of **2.4 to 3.0 s** across runs: borderline. The 90th percentile is **3.2 to 4.1 s**: **misses the target**.
- **Text-to-speech is the largest cost** (about 60 percent) and grows with reply length. Network time to and from the browser is not included, so real-world numbers will be higher.
- Cheaper ideas, not yet tried: show text first and speak after (already how the UI works), shorter replies, a smaller audio format or lower sample rate, streaming speech.

### Through the real app in Docker (keys supplied by Docker Compose from `.env`)
- `/api/health`: Sarvam and Gemini `configured`, `llm.provider: "gemini"` chosen automatically (no `LLM_PROVIDER` set).
- `POST /api/providers/verify`: **both `verified: true`** after real calls.
- Typed Tenglish turn: HTTP 200 in **0.95 s**; replay with the same key: **0.02 s**, `replayed: true`, no provider call.
- Reply speech: HTTP 200, `audio/wav`, 544,532 bytes (about 12 s of audio), **1.72 s**.
- That Telugu reply audio uploaded back as a spoken turn: HTTP 200 in **1.70 s**; STT took 691 ms and transcribed it almost word for word.
- Silence upload: fixed Telugu "I couldn't hear you" message, nothing stored.
- Stored: text only, no audio.

## Defects found by live testing and fixed
1. **Reply language drift.** English questions got Hindi or romanized-Telugu replies because earlier turns in another language pulled the model. A system-prompt rule was not enough. Fix: a `[Reply in English.]`-style directive appended to the latest message only (never stored), plus the prompt rule. After the fix, 19 of 19 replies matched.
2. **Typed English was labelled Telugu.** Typed text had no language detection and fell back to the household language. Fix: typed text gets a language only from its script; Latin text is "not detected" and the prompt says so.
3. **Spoken language of a reply** followed the input, so an English voice could read Telugu text. Fix: the reply's own script decides the text-to-speech language (`replyLanguage`).
4. **The model blamed the medicine** ("maybe that's why you feel tired") for a symptom: an implied medical cause. Fix: an explicit prompt rule against suggesting causes or linking symptoms to medicines. Zero violations in 12 samples afterwards, but this is a non-deterministic model and the rule is a second layer only.
5. **Name drift.** "Lakshmi" came back once as the male name "लक्ष्मण" in Hindi, and the demo label "(synthetic)" was being given to the model. Fix: only the given name is sent. Not seen again in later runs.
6. **429s were shown as "unavailable (429)".** Now: "Gemini is busy (rate limit reached). Please wait a minute and try again."
7. **Test servers could inherit real keys.** `next start` and `docker compose` read `.env`. The Playwright servers now blank every provider variable, and `docker-compose.yml` passes the new variables through.

## Regression results on the final code
| Check | Result |
|---|---|
| `npm run typecheck` / `npm run lint` | exit 0 / exit 0 |
| `npm run build` | exit 0 |
| `npm run test:unit` | **84 passed** |
| `npm run test:integration` (real Postgres, stubbed providers) | **41 passed** |
| `PLAYWRIGHT_CHANNEL=msedge npm run test:e2e` | **11 passed** |
| `npm run test:live` (real services) | **34 passed** (19 pipeline runs, 12 sampling runs, 3 probes) |
| Docker with every provider variable blank | app `healthy`, `/api/health` shows all three "key not set", `llm.provider: null`; voice calls return a clear 503 |
| Scan of 97 project and log files for the real key values | **0 matches** |

Tests changed to match intended behaviour: the keyless message is now "ANTHROPIC_API_KEY or GEMINI_API_KEY not set", the health JSON gained `gemini` and `llm`, and replies now carry `replyLanguage`.

## Not verified (remaining blockers)
1. **No real human speech, microphone or phone.** All audio is Sarvam-generated. Elderly, noisy, accented or hesitant speech is untested, so the 19/19 recognition rate is optimistic. The browser microphone path was tested only with Chromium's fake tone (previous report).
2. **Nobody has listened to the spoken replies.** They are valid WAV files of plausible length, but the voice quality and naturalness in Telugu and Hindi are unjudged. Please listen on a real device. The default voice `shubh` is a male-sounding name.
3. **Persona gender is inconsistent in Hindi** (some replies use male verb forms, some female). It should be fixed once to match the chosen voice. This needs your decision.
4. **Telugu wording quality is unreviewed by a native speaker.** One run produced an odd word for "save" (`సంచయం`), and typed romanized-Telugu replies read stiffly.
5. **The 3 s target is not met at the 90th percentile** (above). Network and browser time are not measured.
6. **Free-tier privacy and quota.** Free-tier Gemini may use content to improve Google's products and rate-limits bursts (429). Fine for the synthetic demo; **not acceptable for real elder data**. A paid tier or another provider is needed for any real use, and a public demo with several simultaneous visitors could hit 429 (a retry button exists; there is no automatic retry or provider fallback).
7. **Anthropic was not tested live** (no key). Its adapter is preserved and unit-tested.
8. **Only 13 utterances, not the 30 labelled ones planned for Phase 7.** No word error rate or clarification-rate figures exist yet.
9. **Safari/iOS and a real Android phone are untested.**

## How to repeat
1. Keys go in the git-ignored `.env` (`SARVAM_API_KEY`, `GEMINI_API_KEY`; optionally `LLM_PROVIDER=gemini`). Never paste them into chat.
2. `npm run test:live` (about 5 minutes, paced to stay under Gemini's burst limit; `LIVE_PACE_MS` changes the pause).
3. Real checks by a person: pair an elder device on a phone over HTTPS or on `localhost`, press Talk, speak the sentences in `tests/live/voice-pipeline.live.ts`, and listen to the replies.
