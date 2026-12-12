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
