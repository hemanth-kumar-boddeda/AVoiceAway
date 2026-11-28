# Roadmap

Deadline: 30 Nov 2026, 11:59 PM IST. One submission. Phase gates follow `CLAUDE.md`.

| # | Phase | Status |
|---|---|---|
| 1 | Foundation: skeleton, schema and migrations, synthetic demo, pairing, consent, health, Docker, tests | **Complete and verified.** Committed on `phase-1-foundation`. See `docs/phase-reports/phase-1.md`. |
| 2 | Voice: real mic, Sarvam STT/TTS, Gemini or Claude, language switching, cancellation, errors | **NOT complete.** The pipeline works end to end (verified on synthetic speech), but two human validations failed the experience standard (voice naturalness 2/5 twice; emotional intelligence 3/5; emergency communication 3/5). A voice-quality workstream is planned in [`docs/plans/voice-quality-plan.md`](docs/plans/voice-quality-plan.md): blind listening test of candidate voices, persona and speech rendering, emergency mode, turn-taking. Awaiting approval. Reports: `phase-2-live.md`, `phase-2-manual-findings.md`, `phase-2-companion.md`. |
| 3 | Care: multi-intent parsing, clarification, medication log and history, dedupe, negation, corrections | **Built and tested; awaiting your verification.** Medicine reports need an explicit yes, corrections supersede (history kept), history answers come from the database, wellness notes, consent-gated caregiver digest API. See `docs/phase-reports/phase-3.md`. |
| 4 | Family: scoped caregiver timeline, cross-session polling sync | **Verified, with one item BLOCKED.** Dashboard, elder-controlled sharing, withdrawal, honest sync status. Second-pass acceptance: persistence after reload, app restart and database restart PASS (19 of 19 steps); two-household isolation PASS; pairing with expired and reused codes PASS; withdrawal across two sessions 1.3 to 1.6 s with no data through direct API PASS; 12 foreground updates min 437 ms, median 1231 ms, max 2109 ms, all under 3 s PASS; provider failures create no records PASS; 576 tests pass; keyless Docker PASS. **A person speaking into the physical microphone has not been tested (BLOCKED).** See `docs/phase-reports/phase-4.md`. Phase 5 not started. |
| 5 | Proactive and emergency: independent scheduler, alert state machine, escalation | Not started (if time permits). **Real alert states and caregiver acknowledgement** (pending, provider-accepted, delivered with evidence, acknowledged, failed, escalated); urgent events appear in the Digest with their true state; scheduled daily Digest delivery. Nothing may claim a call or alert succeeded without confirmation. |
| 6 | UI: user-supplied references, voice-reactive orb, accessibility | Not started. Includes the emergency screen if approved in the voice plan. |
| 7 | QA and deploy: 30+ labelled utterances, measured latency, clean-clone test, live URL (needs approval) | Not started |
| 8 | Submission: README, demo video, pitch PDF, final checks | Not started |
| Optional | **Saathi Vision:** consent-based single-photo description with a multimodal model; synthetic images only; no diagnosis or "you are safe" statements; never delays emergency guidance | Assessed, not scheduled. See the voice-quality plan, section 8. |

## Round 2 language scope (revised 28 Nov 2026)
- **Primary, held to the quality bar:** Telugu, Hindi, Tenglish (Telugu-English) and Hinglish (Hindi-English): conversational depth, one consistent female voice, emotional delivery, natural regional pronunciation.
- **Secondary:** English keeps working as it does today. Nothing existing is removed.
- **Not validated in Round 2:** Marathi, Bengali, Tamil, Odia, Kannada, Malayalam, Gujarati, Punjabi and the other scheduled languages. No development time or API credits go to them. The listening clips already made for Marathi, Bengali, Tamil and Odia were exploratory, and Tamil and Odia were never generated or rated. They are not claims of support.
- **Architecture stays extensible:** language is data (language code, speaker, prompt notes), not code, so a language can be added later without a rewrite. Recognition and reply models are already multilingual.
- **Finale roadmap:** expand to the other languages one at a time, each only after native-speaker review and a voice that stays the same person. See [`docs/language-matrix.md`](docs/language-matrix.md).
- **Round 2 focus:** conversational depth, medication memory, caregiver connectivity, emergency assistance.

**Primary demo:** medication reporting and retrieval with caregiver sync.
