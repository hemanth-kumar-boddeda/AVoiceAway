# AVoiceAway product ledger (branch `conv-quality`, 2026-12-11 evening)

One ledger. Evidence classes are never mixed: **M** mocked/unit, **I** automated integration (real DB, scripted providers), **E** browser e2e (headless, mocked voice), **T** typed provider test (real Gemini, no audio), **A** real audio (Sarvam STT/TTS), **H** human acceptance, **P** physical Pixel. Earlier requirement rows stay in `REQUIREMENT_MATRIX.md`; this file records what changed since and what is still open.

## Measured (real numbers)
| Measure | Value | Class | Source |
|---|---|---|---|
| Human session, end of speech to reply (22 turns, v4 Flash, before changes) | median 4.0 s, p90 8.9 s, max 11.5 s | A+H | `audit/timings/acceptance.jsonl` (nh worktree) |
| Same, stage medians | endpoint 1.63 s, STT 0.56 s, Gemini 1.52 s (p90 6.2 s), TTS first audio 0.23 s | A+H | same |
| Human session on candidate, 4 turns | response 3.7 / 4.6 / 6.4 / 4.3 s, 6th turn 504 `model_timeout` | A+H | `audit/timings/cq.jsonl` |
| Typed soak, 5 min, 22 turns | 22/22 ok, median 1.6 s, p90 2.2 s | T | `tools/soak.mjs` |
| Typed soak, 10 min, 44 turns | 44/44 ok in a row, median 1.4 s, p90 2.2 s, max 2.4 s; 49/49 Gemini calls 200; peak 7 calls/min of 15 | T | `audit/timings/gemini-calls.jsonl` |
| Live-microphone continuous 5 min / 30+ exchanges / 10 min | **NOT YET MEASURED** | A+H | needs a human run |

Typed soaks exclude STT, TTS, the browser mic and the playback path. They do not show live reliability.

## Failure analysis (not guessed)
- Acceptance run: 2 turns `failed:1,timeout:1` = server 504 `model_timeout` (12 s limit). Cause of the stall not recorded then.
- Candidate run: 6th turn failed the same way. Counters were far under every cap (STT 32/240 s, TTS 379/2500 chars). The page stops only after 3 errors in a row, 30 turns, or 3 "nothing heard" in a row; none occurred.
- Gemini quota: free tier 15 requests/min. Hedging peaked at 7/min. Not exhausted in either soak. A 429 burst was reproduced only by an unpaced replay.
- Added: `api.model_timeout` log with stage (`stt`/`llm`), `voice.stt_retry`, per-call `gemini-calls.jsonl`, one automatic client retry on 503/504 (nothing is stored on a timed-out turn), STT stall retry after 6 s. **The next live failure will name its stage.**
- Tried and reverted: running the wellness follow-up in parallel with the reply. Most replies already carry the note, so it wasted calls and quota; 4 integration tests ("costs no extra model call") correctly failed.

## Implemented since the last candidate
| Item | Class | Evidence |
|---|---|---|
| Prompt without stock reactions/forced questions; habit-aware (tics, openers, no consecutive questions) | M, T | `tests/unit/prompt*.test.ts`, `habits.test.ts`, replay of real lines |
| Hedged Gemini call (2.5 s) | M | `tests/unit/gemini.test.ts` |
| Spoken app control: open My Day / More / Talk / Home, go back, dark/light/system, "what can you do" (closed list, fixed words, screen change only) | M, I | `tests/unit/app-control.test.ts` (21), turn branch before the model. Browser action not exercised with real audio. |
| Theme: System (default) / Light / Dark, persisted, follows device live, spoken change | E | `phase6-theme.spec.ts` (updated for the new default) |
| PWA: manifest, icons (192/512/maskable/apple), standalone, service worker caching only offline page + icons, offline page with 112 dialer link and "family NOT alerted" | E (manual script) | SW active, manifest linked, offline page served with `tel:112` |
| Roopa voice selectable live (`VOICE_CHOICE_FILE`), chooser :3410 | H | founder chose Roopa, Ritu second |

## Open / not done (honest)
- **Real-time engine**: streaming STT, partial-transcript processing, first-sentence TTS and speculative start were NOT built. Reasons from measurement: the 1.6 s endpoint wait (kept for elders who pause) is 40% of the median; Gemini tail is the 5-10 s cases; replies are 1-2 sentences, so first-sentence TTS saves ~0.5 s. Pipecat POC: benchmark rated it not cleared (emergency and barge-in unverified live); kept as non-foundation. Hedge + stall retries address the tail; the median goal (<3 s) is **not** shown to be met on live audio.
- Spoken navigation: the session now lives in the elder layout (`voice-session.tsx`) and survives moves between elder screens (E: `voice-continuity.spec.ts`, fake mic, mocked voice). Real-audio/real-phone behaviour NOT verified. Leaving the page to the background ends listening openly (tap Talk again); no background listening is claimed.
- Hybrid onboarding, memory review/forget, cross-session recall, consent control by voice, emergency, medication: existing v8 code and tests (integration suite below); **not re-verified by real audio or on a second device this session**.
- Android APK: **not built**. Android command-line tools exist, but no Pixel is attached and a trusted-web-activity/wrapper needs a public HTTPS URL; nothing is deployed and deployment is not authorized. Local http would break microphone rules.
- PWA install on Pixel: not tested (no device). Offline: help page only; no offline AI, no offline alerts.
- Caregiver phone bottom tabs added; desktop sidebar already existed. Elder bottom nav (Talk / My day / More) added. Responsive/a11y sweep: 180 combinations (5 widths x light/dark x 100%/200% text), E only (`audit/pc-audit.mjs`); no screen-reader (VoiceOver/TalkBack) run.
- Sarvam dashboard balance not checked (no access); estimates only.

## Regression (this build)
- Unit: 950/950. Integration (real Postgres, scripted providers): 563 passed after reverting the parallel call, 4 failed before reverting it (re-run of the 3 files: 39/39). Full integration re-run recorded in the final report.
- e2e: `phase6-theme.spec.ts` 6/6 after updating the default-theme test. Other e2e specs not re-run this session.
