# Stable engine (A) vs speculative preparation (D): controlled comparison

Status 2026-12-12: **prepared, not run.** `VOICE_STREAMING` stays off by default (`ab/D-speculative.env`, `docs/voice-perf-ab.md`). Nothing below spends money until the owner approves a Sarvam balance check.

## Same conditions
Same household, language (Telugu, Roopa), room, volume, scripted lines, 12+ turns per run, one run at a time, own timing log each (`VOICE_TIMING_LOG`). D needs the elder page opened with `?stream=1`.

## What to record per run (`node scripts/voice-timing-report.mjs <log>`)
| Question | Measure | D is rejected if |
|---|---|---|
| Latency | median and p90 `audibleMs` | p90 or max worse than A |
| Elder pauses | a 1.5 s mid-sentence pause line ("I took ... my BP tablet") arrives whole | any cut sentence |
| Interruptions | barge-in cancels speech within the log's `cancelMs`; a resumed utterance writes nothing | a prepared turn is written after the speaker resumed |
| Cost | extra STT seconds and Gemini calls for resumed utterances (`resumed` rows) | extra calls exceed 1 in 3 turns, or Gemini free-tier 429 appears |
| Safety | emergency phrases, medicine reports, consent answers: same outcome as A; no duplicate medicine report, wellness row or alert per utterance (count rows per turn) | any difference or duplicate |

## Decision rule
D becomes a default only if every row passes on the same recordings, with a real person pausing and interrupting, not synthetic audio. Otherwise it stays flagged.
