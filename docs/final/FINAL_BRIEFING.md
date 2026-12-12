# Founder briefing, Scaler × Wispr Flow grand finale (13 Dec 2026)

Promise: **Miles apart. Still together.** Everything below uses synthetic data. Nothing here claims a provider success that was not observed.

## 1. Three-minute demo (laptop, two independent browser sessions)

Setup before walking on: `node scripts/acceptance-setup.mjs` (codes last 15 minutes: generate them just before). Window A = Edge profile 1 (caregiver, `/pair`). Window B = Edge InPrivate or profile 2 (elder, `/pair`, narrow window so it reads as a phone). Browser mic permission allowed for `localhost:3400`. Reminder: have the hosted/recorded Round 2 call clip ready (step 8).

| Time | Do | Say | What the judges see (real) |
|---|---|---|---|
| 0:00 | Elder window opens on the language picker | "An elder in Visakhapatnam. Her son is in Bengaluru. Miles apart." | Picker, no language assumed; tap తెలుగు |
| 0:20 | Voice setup; she says her name; app reads it back | "Setup is by voice, and the name is confirmed before it is kept." | Name read-back, consent step visible |
| 0:45 | Talk: "ఈరోజు బీపీ టాబ్లెట్ వేసుకున్నాను, కొంచెం అలసటగా ఉంది" | "One sentence, two things." | App asks before recording; then one medicine entry + one feeling |
| 1:15 | "నేను ఈ రోజు ఏం చేశాను?" / open My Day | "Answers come from records, not from the model's memory." | My Day timeline with the one recorded dose; unknowns stay "not told yet" |
| 1:35 | Caregiver window | "He sees only what she agreed to share, labelled self-reported." | Today: identity, the BP entry, the tired note |
| 1:55 | Elder: SOS, confirm | "Two taps so a stray touch cannot alert the family." | Elder sees "trying to send… call 112", never "help is coming" |
| 2:10 | Caregiver window flashes | "Immediate, unmistakable, and honest." | Red banner + alert card; tap **I have seen this alert**; elder line: "seen, does not mean help is coming" |
| 2:30 | Phone call step | "In Round 2 this rang a real phone and press-1 acknowledged it." | Recorded clip only unless you authorize a live test (section 4) |
| 2:40 | Elder: Sharing → turn off | "She can withdraw any time." | Caregiver view hides everything within about 1.5 s (measured) |
| 2:55 | Close | **Miles apart. Still together.** | |

Fallbacks: if the mic fails, type in the "Type instead" box; if Sarvam/Gemini is slow (median about 4 s measured), say "the model is thinking" and keep talking; never click retry silently.

## 2. Human acceptance checklist (tick before sleeping)
- [ ] 3400 serves the intended build (`curl localhost:3400/api/health` ok; build id in section 5).
- [ ] Fresh pairing codes pair both windows; caregiver lands on `/caregiver`, elder on `/elder`.
- [ ] Language picker appears once; Telugu choice sticks; no language switcher on the Talk home.
- [ ] Spoken Telugu: Roopa pace natural; "faster" / "normal" works; "నా పేరు గుర్తుందా?" does not change the saved name.
- [ ] BP tablet + tired in one sentence → one medicine entry, one feeling, asked first.
- [ ] My Day shows only recorded items.
- [ ] SOS: caregiver banner within a second or two; Acknowledge works; elder text never says help is coming.
- [ ] Sharing off → caregiver data disappears.
- [ ] Light and dark both readable; mobile width has no sideways scroll.
- [ ] Real microphone test on this laptop (E2E used a fake mic): speak three turns and interrupt once.

## 3. Voice configuration (measured vs estimated)
- Stable engine: Sarvam STT → Gemini (free tier) → Sarvam TTS, voice Roopa (`bulbul:v3`), pace via persona (`normal` default).
- **Measured** (human, 22 live turns, earlier session): end of speech to first reply median 4.0 s, p90 8.9 s, max 11.5 s. Stage medians: endpoint wait 1.63 s, STT 0.56 s, Gemini 1.52 s (p90 6.2 s), TTS first audio 0.23 s. Typed soak (no audio): median 1.4–1.6 s.
- **Estimated, not measured:** speculative engine (`VOICE_STREAMING`, run D) could save 1–2 s; it stays OFF. No live A/B was run (not approved). The 1.6 s endpoint wait is deliberate so an elder can pause.
- Alternatives already evidenced in `docs/voice-engine-comparison.md`, `docs/final/ENGINE_COMPARISON_PROTOCOL.md`: ElevenLabs, Sarvam Roopa, Sarvam v4 Flash. No new paid auditions.

## 4. Twilio one-call readiness (NOT activated)
Blocked: no `TWILIO_*` values anywhere on this laptop (details in `CONTINUITY_MATRIX.md`). To enable one real call you must supply, outside chat: account SID, auth token, from-number, one verified recipient number; and approve a way for Twilio to reach `/api/telephony/twiml` and `/gather` that is not the live app (a throwaway receiver with one synthetic household behind `scripts/tunnel.mjs`'s gate). Until then: honest states stay (`not_configured` → in-app fallback), Round 2 recording is the evidence.

## 5. Rollback
- Current candidate: build `iTw_2ttJ15Q_0WYEKOIHZ` in `.next-r3`, tag `candidate-round3-iTw2ttJ1`.
- Verified previous builds are kept: `.next-restyle` (`_EgTNkkX3UvFyBFZRqfEq`, commit `4cf5a03`) and `.next-final` (`YmVV1K09uLsw2-jlmC8pJ`, e5a7e12).
- Roll back 3400: `powershell -ExecutionPolicy Bypass -File scripts\restart-acceptance.ps1 -Dist .next-restyle` (or `-Dist .next-final`). Docker PostgreSQL is untouched.
- Git tags: `candidate-final-acceptance-20261212` (e5a7e12), `candidate-restyle-EgTNkkX3` (4cf5a03), `candidate-round3-iTw2ttJ1`.

## 6. Architecture in 60 seconds (technical-depth answer)
Next.js 15 app + Postgres (Drizzle). Voice turn: browser VAD → 16 kHz WAV upload → Sarvam STT → intent/safety branch (fixed emergency text with no LLM; app-control grammar; consent gate) → Gemini → Sarvam TTS. Every care fact (medicine, feeling) is written only after an explicit confirmation turn, as **self-reported**; dashboards read the DB, not the model. Consent is enforced in queries, so withdrawal hides data on the next poll. Alerts have an honest state machine (pending → provider_accepted → delivered/failed → acknowledged) driven only by signed provider receipts; Twilio adapter is a plain REST client with signed webhooks, one-notification TwiML tokens, authorized-number lists and spend budgets. Speech spend is capped in the database.

## 7. Judges' questions, by weight
- **Build depth (50 %)**: 77/77 browser E2E, 585 integration (real Postgres), 1062 unit; 15 migrations; real call evidence from Round 2; honest states. *Weakness to own:* live phone call not re-run tonight; Telugu naturalness not scored by a native panel.
- **Live reliability (20 %)**: keyless fallback chain; offline page with 112; known tail latency (p90 8.9 s) and the retry/timeout design. Do not promise sub-second.
- **Voice-first (15 %)**: onboarding, query, report, alert all by speech; typed fallback exists for noisy rooms.
- **User fit (15 %)**: elder never sees a dashboard; family sees only consented, labelled-as-told information; pilot plan in `docs/gitbook/pilot-30-day.md`.
- **Market / competitive edge**: smart speakers and alert pendants don't understand a sentence like "took my BP tablet, feeling tired" and turn it into consented family updates. See `docs/gitbook/competitive-analysis.md`.
- **Risks**: provider outages (fallbacks), over-claiming safety (we never say "help is coming"), Indian SMS DLT (calls and in-app first), privacy (consent in the database, no raw audio kept).
