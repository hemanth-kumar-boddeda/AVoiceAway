# Roadmap

Deadline: 30 Nov 2026, 11:59 PM IST. One submission. Phase gates follow `CLAUDE.md`.

| # | Phase | Status |
|---|---|---|
| 1 | Foundation: skeleton, schema and migrations, synthetic demo, pairing, consent, health, Docker, tests | **Complete and verified.** Committed on `phase-1-foundation`. See `docs/phase-reports/phase-1.md`. |
| 2 | Voice: real mic, Sarvam STT/TTS, Gemini or Claude, language switching, cancellation, errors | **NOT complete.** The pipeline works end to end (verified on synthetic speech), but two human validations failed the experience standard (voice naturalness 2/5 twice; emotional intelligence 3/5; emergency communication 3/5). A voice-quality workstream is planned in [`docs/plans/voice-quality-plan.md`](docs/plans/voice-quality-plan.md): blind listening test of candidate voices, persona and speech rendering, emergency mode, turn-taking. Awaiting approval. Reports: `phase-2-live.md`, `phase-2-manual-findings.md`, `phase-2-companion.md`. |
| 3 | Care: multi-intent parsing, clarification, medication log and history, dedupe, negation, corrections | **Built and tested; awaiting your verification.** Medicine reports need an explicit yes, corrections supersede (history kept), history answers come from the database, wellness notes, consent-gated caregiver digest API. See `docs/phase-reports/phase-3.md`. |
| 4 | Family: scoped caregiver timeline, cross-session polling sync | **Verified, with one item BLOCKED.** Dashboard, elder-controlled sharing, withdrawal, honest sync status. Second-pass acceptance: persistence after reload, app restart and database restart PASS (19 of 19 steps); two-household isolation PASS; pairing with expired and reused codes PASS; withdrawal across two sessions 1.3 to 1.6 s with no data through direct API PASS; 12 foreground updates min 437 ms, median 1231 ms, max 2109 ms, all under 3 s PASS; provider failures create no records PASS; 576 tests pass; keyless Docker PASS. **A person speaking into the physical microphone has not been tested (BLOCKED).** See `docs/phase-reports/phase-4.md`. Phase 5 not started. **Correction after the owner's microphone test:** natural register, elder-chosen woman or man voice and friend or family manner, and reliable replayable audio, verified with real playback in a browser; 590 tests pass. See the report. |
| 5 | Proactive and emergency: independent scheduler, alert state machine, escalation | **Built and tested; awaiting your verification.** Scheduler (in-process and protected tick endpoint), medicine reminders and daily check-in, spoken-emergency and SOS alerts, caregiver acknowledgement, retries, escalation, evidence-based delivery states, fixed guidance that needs no AI or voice. **Never run against a real phone: no telephony credentials were available**, so real texts and calls are untested. See `docs/phase-reports/phase-5.md`. |
| 6 | UI: voice-reactive orb, accessibility, onboarding, caregiver dashboard | **Built and tested; awaiting your verification.** Round 2: dark-first theme with light mode, Telugu/Hindi/English controls, skill-driven critique, measured contrast. Iridescent WebGL orb driven by real listening (microphone level), thinking and speaking states, with CSS fallback and reduced-motion support; Call 112 and Alert my family always on screen; optional first-run setup with voice samples; restyled caregiver dashboard and alerts; reminder disclosure. **No UI reference files were supplied**, so the design follows the written brief. Screenshots and results in `docs/phase-reports/phase-6.md`. |
| 7 | QA and deploy: 30+ labelled utterances, measured latency, clean-clone test, live URL (needs approval) | Not started. **Mandatory checks:** real Twilio calls, real SMS delivery, acknowledgement receipts, native-language audio review (Telugu and Hindi), deployed scheduler verification (reminders still need the elder page open until push exists). |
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

## Personality and personalization backlog (saved 28 Nov 2026; only the first row is built)
Built now (Phase 4 correction): the elder chooses a woman's or a man's voice and a "friend" or "family-inspired" manner (`/api/voice/preferences`); a more natural spoken register in the prompt; audio made once and replayable. Saathi stays an AI in every combination and never claims or imitates a relative.

| Phase | Item |
|---|---|
| 5 Proactive | Check-ins, reminders and caregiver-alert wording in the chosen voice and manner; time-of-day greetings; never "help is coming" unless confirmed. |
| 5 Proactive | The owner's remaining conversation examples (to be supplied) become the written style guide for proactive messages. |
| 6 UI | "Hear this voice" sample before choosing; large voice and manner picker with audio previews; speech-pace choice (slower or normal); orb that follows the voice. |
| 6 UI | Elder-side view of what the family sees. |
| 7 QA | Blind listening test of the male voice (the current male voice is a provisional premade choice, not yet listened to by the owner); native-speaker review of the Telugu and Hindi family manner and of the fixed Hindi sentences; the owner's conversation examples run as labelled test conversations with a judge and human check. |
| 7 QA | Fix English messages occasionally answered in Hindi or Telugu (language drift). |
| Later (camera) | **Camera-assisted medication identification:** the elder (or caregiver) shows the strip or bottle, packaging OCR reads the printed name and strength, and it is matched against the caregiver-confirmed medication list; a match is only a suggestion the elder confirms by voice, a non-match is never guessed at, and no image is kept without consent. NOT built; no camera code exists. |
| Later | Preferred form of address and honorific chosen by the elder; remembered interests (music, festivals, stories, family names the elder mentions) kept only with consent; regional dialect notes; additional voices per language; native-recorded fixed phrases. |
