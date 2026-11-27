# Roadmap

Deadline: 30 Nov 2026, 11:59 PM IST. One submission. Phase gates follow `CLAUDE.md`.

| # | Phase | Status |
|---|---|---|
| 1 | Foundation: skeleton, schema and migrations, synthetic demo, pairing, consent, health, Docker, tests | **Complete and verified, including the keyless Docker start.** Committed on `phase-1-foundation`. See `docs/phase-reports/phase-1.md`. |
| 2 | Voice: real mic, Sarvam STT/TTS, Claude, language switching, cancellation, errors | **Live pipeline verified with real Sarvam and Gemini on synthetic speech** (Gemini added as a selectable provider). Not verified with a real voice, microphone or phone, or by listening to the replies; latency p90 is above the 3 s target. See `docs/phase-reports/phase-2-live.md` and `phase-2-companion.md` (companion refinement after manual testing; new prompt unmeasured live). Phase 3 not started. |
| 3 | Care: multi-intent parsing, clarification, medication log and history, dedupe, negation, corrections | Not started |
| 4 | Family: scoped caregiver timeline, cross-session polling sync | Not started |
| 5 | Proactive and emergency: independent scheduler, alert state machine, escalation | Not started (if time permits) |
| 6 | UI: user-supplied references, voice-reactive orb, accessibility | Not started |
| 7 | QA and deploy: 30+ labelled utterances, measured latency, clean-clone test, live URL (needs approval) | Not started |
| 8 | Submission: README, demo video, pitch PDF, final checks | Not started |

**Primary demo:** medication reporting and retrieval with caregiver sync.
