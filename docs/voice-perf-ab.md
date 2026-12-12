# Voice performance A/B (prepared 2026-12-12, NOT run)

No provider has been called for this. Live runs need the owner's approval and a Sarvam balance check first. Gemini free tier only.

## Measured without any provider (local database, scripted instant model)
`prepMs` (server time before the first model call), 40 turns, `tests/integration/prep-timing.test.ts`:

| | median | p90 | max |
|---|---|---|---|
| before (sequential reads) | 29-31 ms | 33-40 ms | 79-86 ms |
| after (independent reads together) | 16 ms | 21-23 ms | 82-102 ms |

Only read-only queries moved (household, persona, last reply, medicines; then history, care context, memory lines, "to know" list). Nothing inside the write transaction changed. This is about 14 ms on a local database; on a hosted database each round trip is longer, so the saving there is larger but unmeasured. It is invisible next to a 1-3 s model call: do not count it as a response-latency improvement.

## Configurations (one factor each; files in `ab/`)
| Run | File | Changes from A |
|---|---|---|
| A | `ab/A-baseline.env` | nothing: hedge 2500 ms (built-in), `VOICE_FAST` off (silence 1600 ms) |
| B | `ab/B-hedge1500.env` | `GEMINI_HEDGE_MS=1500` only. Bounded: one hedge in flight, at most `GEMINI_HEDGE_MAX_PER_MIN=5` a minute (Gemini free tier is about 15 requests a minute in all) |
| C | `ab/C-fast1200.env` | `VOICE_FAST=1`, `VOICE_END_SILENCE_MS=1200` only |

Nothing is a default. `docker-compose.yml` passes the variables through empty, which means the built-in values.

## Run (PowerShell, repo root; same recordings, same room, one run at a time)
```powershell
# A (repeat with B and C: only the env file changes). Each run gets its own timing log.
Get-Content ab\A-baseline.env | Where-Object { $_ -match '^[A-Z_]+=' } | ForEach-Object { $k,$v = $_ -split '=',2; Set-Item "Env:$k" $v }
$env:VOICE_TIMING_LOG = "audit\timings\A.jsonl"; $env:APP_PORT = "3220"
docker compose up -d app
node scripts/voice-timing-report.mjs audit\timings\A.jsonl     # also B.jsonl, C.jsonl
```
Do not put these variables in `.env`; an empty shell variable would fall back to it. Clear them between runs (`Remove-Item Env:GEMINI_HEDGE_MS` etc.).

## Reject a configuration if, against A on the same recordings, any of these is worse
1. **Transcription truncation**: count utterances whose stored transcript lacks the end of what was said (read the transcript against the script). Any increase rejects C.
2. **Duplicate actions**: more than one medicine report, wellness row or alert for one utterance (`select` count per turn; the idempotency tests say none is expected).
3. **Timeout rate**: failed or `model_timeout` turns in the report (`failed turns=`, `timeouts=`).
4. **Slow tail**: p90 or max of `audibleMs` (end of speech to first audible sound) higher than A. A better median alone is not enough.
5. **Elder pauses**: a script line with a 1.5 s mid-sentence pause (for example "I took ... (pause) my BP tablet") must still arrive whole. If C cuts it, reject C.
6. **Quota**: B must show no 429 from Gemini in the log.

## Not claimed
Whether B or C helps is unknown until run. Median and p90 need at least 12 turns per run to mean anything; five turns is an anecdote.

---
# Update 2026-12-12 (workstream A): where the time goes, and what was recovered

## Measured baseline (19 real turns, `audit/timings/acceptance.jsonl`, Roopa on Gemini free tier; medians)
| Stage | median | p90 | share of 4.1 s to first sound |
|---|---|---|---|
| Wait for end of speech (endpoint) | 1629 | 1638 | 40 % |
| Speech-to-text (batch REST, starts only after the wait) | 518 | 675 | 13 % |
| Model (Gemini) | 1109 | 3790 | 27 % (the p90 is the slow tail) |
| Server prep/checks/db | ~130 | ~190 | 3 % |
| Speech synthesis ready + first sound | 1072 | 1432 | 26 % (includes 246 ms of leading silence in the audio) |

Everything is serial. So: shortening the silence (1600 -> 1200) saves at most 400 ms; the Gemini hedge only trims the p90 tail. Neither can reach 1 s: the endpoint wait alone is 1.6 s. A sub-second target needs the stages to **overlap**.

## The five levers, honestly
1. **Speculative preparation (recovered, flag-gated, this change).** After 600 ms of silence the browser sends the utterance; the server runs STT + model + every reply check, then waits at a gate. If the 1600 ms end confirms, the already-prepared stored reply returns at once; if the speaker resumes, the preparation is cancelled and nothing was written. This hides STT and the model (about 1.6 s) inside the endpoint wait. Expected best case: first sound about 1.1-1.5 s after speech ends. It cannot reach 1 s while the endpoint wait is 1.6 s; combine with run C's shorter silence for a shot at it.
2. **Streaming STT.** Sarvam's batch REST is what is used. A streaming (WebSocket) transcription would let STT finish at the end of speech instead of 500 ms later. Not built: it needs Sarvam credits to verify and a browser-to-server audio socket Render may not keep alive; speculation already hides most of the same time.
3. **Streaming LLM + early first sentence.** The Gemini `replyStream` building block is recovered (unit-tested). It is deliberately **not wired into the turn**: the prototype spoke the first sentence before the reply checks added since (language match, repetition, claims of saving) could run. Wire it only after those checks can run on a partial sentence.
4. **Streaming TTS.** Already in use (`/text-to-speech/stream`); remaining cost is first-chunk latency plus 246 ms of leading silence in the audio (trimming it is a cheap, unmeasured next step).
5. **Adaptive endpointing / natural interruption.** The patient mode (a speaker who pauses gets a longer silence) and barge-in already exist; speculation makes a short first threshold safe because a wrong guess costs nothing but one extra call.

## What was NOT recovered from `docs/experimental/streaming-rt-proto.patch`
`/api/voice/turn-stream` (NDJSON early-sentence audio) and the `onEarlySentence` wiring in `turn.ts`, for the reason in 3. The patch stays in `docs/experimental/` for that later step.

## Run D (new)
`ab/D-speculative.env` + open the elder page with `?stream=1`. Reject D if, against A on the same recordings: more duplicate actions, any transcription truncation, any timeout increase, or the extra STT+model calls from resumed utterances exceed 1 in 3 turns (cost and the 15 requests a minute Gemini limit; the server already skips speculation when fewer than 6 requests a minute remain). Cost: one extra Sarvam STT call per speculative prepare, roughly doubling STT spend on resumed utterances. Estimate for 12 turns x 4 runs is the INR 15-20 already quoted; **nothing is run until the owner approves after checking the Sarvam balance.**
