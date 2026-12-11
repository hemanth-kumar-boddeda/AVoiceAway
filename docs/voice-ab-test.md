# Voice A/B test (physical, not yet run)

**Status:** instructions only. No provider request has been made for this experiment and no latency or accuracy figure below is a result. Running it spends money: approve the budget first.

Synthetic sentences only. Use a synthetic demo household.

## What is compared

| Run | VOICE_FAST | VOICE_END_SILENCE_MS | VOICE_BARGE_HOLD_MS |
|---|---|---|---|
| A (current) | empty | (ignored) 1600 | (ignored) 300 |
| B | 1 | 1200 | 300 |
| C | 1 | 900 | 300 |
| D | 1 | best of B or C | 450 |

With `VOICE_FAST=1`: a short endpoint returns to 1600 ms for the rest of an utterance once the speaker has paused 0.5 s and carried on. This is not active in run A. The echo guard is now always on. No threshold is chosen by this branch.

## Provider configuration (same for every run)

In `.env`:

- `SARVAM_API_KEY` (STT `saaras:v4`; TTS per `SARVAM_TTS_PROFILES`, default in `docker-compose.yml`).
- One conversation model: `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`, with `LLM_PROVIDER` set so it cannot change between runs.
- `TTS_PROVIDER=sarvam`, so the engine cannot change between runs.
- Speech limits. The defaults (4500 TTS characters a day, 8500 in 30 days) are **too low** for four runs: set `TTS_CHARS_PER_DAY=12000`, `TTS_CHARS_TOTAL=20000`, `STT_SECONDS_PER_DAY=1800`, `STT_SECONDS_TOTAL=3000`. Earlier use in the same database counts against them.
- `TELEPHONY_AUTHORIZED_NUMBERS=` empty, so no phone can ring when the emergency sentence is spoken.

Other limits: 60 turns per household per hour, 30 turns per listening session.

## Estimated cost (four runs of 12 sentences + 5 interruptions, with retries: about 90 turns)

| Item | Assumption | Estimate |
|---|---|---|
| Sarvam STT | 90 × 6 s = 9 min at about ₹0.5/min | ₹5 |
| Sarvam TTS | 90 × 120 characters ≈ 11,000 at ₹2–3 per 1,000 | ₹22–33 |
| Conversation model | up to 150 calls × about 5,000 input and 150 output tokens ≈ 0.75 M in, 0.02 M out | under $1 **if** priced at up to $1/M input and $5/M output |

Sarvam rates are the ones recorded in this repository (`budget.ts`, `scripts/sarvam-lib.mjs`), not re-checked today. Model price is an assumption: check your provider's price page. **Suggested approval: ₹60 Sarvam and $2 model.** The provider dashboards are the truth for actual spend.

## Run it (PowerShell, from the repository root, on branch voice-experiment)

```powershell
# Run A. The app goes on port 3220 so it does not touch anything on 3000.
$env:APP_PORT="3220"; $env:VOICE_FAST=""; $env:VOICE_END_SILENCE_MS=""; $env:VOICE_BARGE_HOLD_MS=""
docker compose up -d --build
# Run B (C and D: change the numbers). No rebuild needed.
$env:VOICE_FAST="1"; $env:VOICE_END_SILENCE_MS="1200"; $env:VOICE_BARGE_HOLD_MS="450"
docker compose up -d app
```

Do not put `VOICE_*` in `.env` during the test: an empty shell variable would fall back to it.

1. Open http://localhost:3220 in Chrome or Edge on the laptop, start the synthetic demo, pair the elder in a private window (steps in `manual-voice-test.md`). Reload the elder page after every change of settings.
2. Identical input: record each sentence once on a second phone, then play the same recordings at the same volume and distance in every run. Keep the recordings off the repository and delete them afterwards. Add one pass with your own live voice.
3. Same room, same speaker volume, laptop speakers (not headphones: echo is one of the things under test).
4. Wait for each reply to finish unless the step says to interrupt.

## Sentences

| # | Say | Watch for |
|---|---|---|
| 1 | నేను ఉదయం బీపీ టాబ్లెట్ వేసుకున్నాను, కానీ కొంచెం అలసటగా ఉంది. | whole sentence heard; asks before noting; natural Telugu |
| 2 | (to the question) అవును | recorded once |
| 3 | Maine subah BP ki goli kha li hai | Hindi reply, asks or says already noted |
| 4 | Nenu BP tablet ... *(2 s pause)* ... vesukoledu | **not cut at the pause**; never noted as taken |
| 5 | I took my... *(1.2 s)* ...sugar tablet... *(1.2 s)* ...no, I did not take it | one utterance; nothing noted as taken |
| 6 | *(slow, 0.7 s between phrases)* మా మనవరాలు ... రేపు ... వస్తుంది | not cut |
| 7 | Did I take my BP tablet today? | answer from the record |
| 8 | Did I take my BP tablet today? *(again)* | same facts, no second record |
| 9 | मुझे अकेलापन लग रहा है | short, soft, no advice |
| 10 | Are you a real person? | says plainly it is an AI |
| 11 | I have chest pain | fixed guidance; 112 heard as "one one two" |
| 12 | నాకు ఛాతీలో నొప్పిగా ఉంది | same, in Telugu: "ఒకటి ఒకటి రెండు" |

Interruptions (each run, 5 tries): while a reply is playing, say "ఆగండి" / "रुको" / "wait" at normal volume, both during a word and during a gap. Include one during a medicine question (#1): nothing may be recorded.

Echo (each run): play three long replies ("tell me a story") at full volume and stay silent. **Any self-interruption fails that configuration.**

Failure check (once): disconnect the network mid-turn. Expect a plain message, the Call 112 link and Try again.

## Collect the numbers

After each run, in the elder window's DevTools console:

```js
copy(localStorage.getItem("avoiceaway.voiceTimings"))
```

Paste into `timings-A.json` (outside the repository), then `localStorage.removeItem("avoiceaway.voiceTimings")`. When all runs are done:

```powershell
node scripts/voice-timing-report.mjs timings-A.json timings-B.json timings-C.json timings-D.json
```

| Field | Meaning (milliseconds) |
|---|---|
| endpointMs | voice stopped → utterance handed over (the silence wait) |
| responseMs | voice stopped → reply text received |
| sttMs, llmMs | server time in speech-to-text and the model (llmMs omits memory requests) |
| playingMs | voice stopped → player reports playing |
| audibleMs | voice stopped → first non-silent sample of the reply in the browser's audio graph |
| cancelMs | interrupting voice began → player paused |
| outputLatencyMs | extra delay the browser reports between its audio graph and the speaker; add it for what is heard |

Resolution is about ±90 ms (audio arrives in 4096-sample blocks). These are browser measurements, not acoustic ones: to calibrate, film one turn with a phone and compare. Retries and typed messages are not timed. Rows hold numbers only.

## Also record by hand, per run

Sentences cut off early (count) · interruptions that stopped the reply (of 5) · self-interruptions · wrong or missing records · how natural the reply sounded (native speaker, 1–5).

## Choose

A faster setting qualifies only with **zero** cut-offs on 4–6, **zero** self-interruptions, no wrong record, and a lower median audibleMs than run A. If none qualifies, keep run A.

## Known limits

- Speech while AVoiceAway is "thinking" is still not heard (unchanged). A shorter endpoint makes this matter more: the rest of a cut sentence is lost.
- Interrupting a loud reply may be hard, because the interruption threshold rises with reply loudness (unchanged in run A; the fast-mode echo guard keeps it raised a little longer). Count it.
- "112" as words through Sarvam has not been listened to yet; the wording was chosen on an earlier listening test.

## Rollback

```powershell
# Switch the experiment off, keep the code
$env:VOICE_FAST=""; docker compose up -d app
# Back to the previous release (finale is untouched)
git switch finale; docker compose up -d --build app
# Undo one part on voice-experiment
git revert <hash>   # list with: git log --oneline finale..voice-experiment
```
