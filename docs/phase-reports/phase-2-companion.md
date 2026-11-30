# Phase 2: companion refinement report

**Branch:** `phase-2-companion`. Input: [manual test findings](phase-2-manual-findings.md) (naturalness 2/5, conversational intelligence 3/5, speed 3/5; Ritu preferred).

**Status: implemented and tested with stubs and real Sarvam latency measurements. The conversation quality of the new prompt has NOT been measured live, and nothing has been validated by a human.** A live evaluation was attempted; it produced no usable data (below).

## What changed
| Area | Change |
|---|---|
| Voice | Ritu on `bulbul:v3` is the default. Model, speakers (global and per language), pace and temperature are configurable (`SARVAM_TTS_*`), so `bulbul:v4-flash` can be tried without touching the baseline. Number preprocessing is on. |
| Speed | Reply audio streams from Sarvam (`/text-to-speech/stream`): measured first audio byte about **215 to 285 ms**, against 0.8 to 1.4 s for the whole clip. The browser plays as it arrives and falls back to the whole file. |
| Companion prompt | Everyday spoken language, mirrors Tenglish and Hinglish, English words kept in English letters, feminine Hindi, honest that she is an AI, one to two short sentences, acknowledge first then one follow-up, no automatic doctor or family referrals for mild discomfort or loneliness, no diagnosis, causes, doses or false reassurance, never claims to save or contact anyone. |
| Guards that do not depend on the model | The name is given to the model only on the first turn. Replies keep at most one question. Typed English is recognised as English. Memory is the last 12 messages within 3 hours. |
| Urgent guidance | Explicit chest pain, breathing trouble, fainting, stroke signs, heavy bleeding, falls, sudden severe headache, sudden confusion and seizure get fixed "press the red Call 112 button" guidance with **no model call**, saying plainly that AVoiceAway cannot call anyone. Negations, hypotheticals, the past, other people and media do not trigger it. It is a safety net, not the Phase 5 emergency system: no alert is created and nobody is contacted. |

## This round: the two approved fixes
1. **Emergencies never depend on the model or its key.** A typed emergency now gets the 112 guidance even with no conversation key set (it was refused with a 503 before) and while the provider is down. Tests: keyless end to end, and a stubbed outage.
2. **Emergencies survive rate limits.** Typed emergencies skip the limit. A spoken message over the limit is still transcribed using a small separate allowance (10 per household per hour), answered only if it is an emergency, otherwise refused with a message that names the red Call 112 button. Every error in the elder voice panel also carries an "Emergency? Call 112" link, and the Call 112 button on the page is static.
3. **Evaluation harness** (`tests/live/companion.live.ts`): replies are saved before the judge runs; a judge outage is recorded as an issue instead of losing the run; the report file is written after every scenario. **It was not run again.**

## Evaluation attempt: no usable results
The judge model (`gemini-3.8-flash`) returned HTTP 429 on all 24 scenarios, and the old harness discarded the replies. The earlier partial run exposed three real defects (English urgent message answered in Telugu without 112, name repeated, two questions at once), which the guards above address. Whether the prompt now meets the quality bar is **unmeasured**.

## Tests (final run)
`typecheck` and `lint` exit 0; `build` exit 0; **201 unit, 61 integration, 12 browser** tests pass. No live provider calls were made this round.

## Known limits
- The detector only knows the phrasings it lists; others reach the model, which is told to give 112 guidance but is unproven live. Phrasing with "if", "he", "yesterday" and similar markers is deliberately not treated as an emergency.
- Telugu and Hindi wording of the fixed guidance and the prompt has not been reviewed by a native speaker.
- How "112" is spoken, voice warmth, pacing and streaming playback are unheard by me; they need human listening. Hindi male/female forms in free replies depend on the model following the prompt.
- Spoken emergencies still need Sarvam speech recognition to work; the allowance only protects against the household rate limit.
