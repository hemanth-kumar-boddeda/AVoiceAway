<p align="center">
  <img src="public/branding/avoiceaway-logo.png" alt="AVoiceAway orb" width="120" />
</p>
<p align="center">
  <img src="public/branding/avoiceaway-wordmark.png" alt="AVoiceAway" width="420" />
</p>
<p align="center"><strong>Miles apart. Still together.</strong><br/>A voice-first care companion for older Indians who live away from their families.</p>
<p align="center">Scaler × Wispr Flow hackathon · Round 2 · Theme: <strong>Everyday Access for All</strong></p>

---

## Overview

AVoiceAway lets an older parent simply **talk** in Telugu, Hindi, English, or a natural mix (Tenglish, Hinglish). Every conversation becomes an honest record the family can see, but only after the elder says yes to sharing. When she asks for help, her family is alerted and phoned. It does not replace emergency services and never claims that help is on the way.

The repository contains the full working prototype: the elder's voice screen, a family dashboard, a live **Care Intelligence** view that shows what the system understood and saved, a PostgreSQL record, and family alerts with a real phone call and press-1 acknowledgement.

> **Status, 30 Nov 2026.** Works end to end on **synthetic households** with live providers (Sarvam speech, Gemini or Claude replies, Twilio call). No real elder has used it. Every limitation is listed below.

## The problem

Millions of families in India live in two cities. The daily check-in (*Did you eat? Did you take your tablet? Are you okay?*) depends on a phone call that one side is often too busy to make, or too tired to take. India had about **149 million people aged 60 and above in 2022** (UNFPA & IIPS, *India Ageing Report 2023*). Many cannot comfortably type, read small screens or navigate apps, and most care apps are built in English for people who can.

## The solution

- **Voice is the whole interface.** After one tap, the elder only speaks. Setup (language, name, age, consent) happens by voice in her own language.
- **Structured, honest records.** One sentence can produce separate records (a medicine report and a wellness note). A medicine report is always labelled *self-reported, not verified*. A missing report is never called a missed dose.
- **Her consent first.** The family sees nothing until she explicitly says yes, and she can withdraw at any time.
- **Help, honestly.** A spoken request for help alerts the family in the app and by phone call. The family presses 1 to acknowledge, and she is told someone has seen it, not that help is coming. AVoiceAway never calls 112 itself: it tells her to press the red **Call 112** button, which is always on screen.

## Key features

| | |
|---|---|
| Multilingual voice | Telugu, Hindi, English, Tenglish, Hinglish. Speech recognition and speech by Sarvam (saaras v4, bulbul). Replies by Gemini or Claude. |
| Voice onboarding | Language → name (confirmed) → age → explicit sharing consent, all by voice. |
| Care records | Medicine reports, meals, activities and mood saved as short labels with timestamps. History questions are answered from the database, never from model memory. |
| Family dashboard | Updates within about 2 seconds. Shows "reported taken", "no report" and so on, never "missed". The family enters prescriptions; **the AI never sets a dose**. |
| Care Intelligence | A live, event-only trace of each turn: heard → understood → confirmed → recorded → family action. Never the words spoken or the model's reasoning. |
| Alerts | In-app alert, SMS attempt, then a voice call to the family. Press 1 to acknowledge. Each delivery state is shown honestly (pending, accepted, delivered, acknowledged, failed). |
| Pairing | The family creates a one-time code; her phone enters it once. |
| Cost guard | A hard speech budget (seconds of speech-to-text, characters of text-to-speech) is enforced in the database before every live call. |

## Screenshots

Frames from the recorded live demo (synthetic household).

| Telugu setup and consent | Medicine report (self-reported, not verified) |
|---|---|
| ![Consent](docs/screenshots/consent-telugu.jpg) | ![Medicine record](docs/screenshots/medicine-record.jpg) |
| **Family acknowledged the alert (not proof help has arrived)** | **Same app in Hindi** |
| ![Alert acknowledged](docs/screenshots/alert-acknowledged.jpg) | ![Hindi](docs/screenshots/hindi-setup.jpg) |

**Demo video (2:58):** [youtu.be/2vrjKS6P-3w](https://youtu.be/2vrjKS6P-3w): live Telugu, Tenglish and Hindi voice, consent, medicine report, and a real family call with press-1 acknowledgement.

## Architecture

```
 Elder phone (browser, mic)          Family phone (browser)
        │  audio (16 kHz WAV)                 ▲  polling, about 2 s
        ▼                                     │
 ┌──────────────── Next.js 15 (App Router, TypeScript) ───────────────┐
 │  /api/voice/turn → Sarvam STT → safety rules → Gemini / Claude     │
 │        → zod-validated intent → deterministic care rules → write   │
 │  /api/voice/tts  → ElevenLabs (optional) → Sarvam TTS fallback     │
 │  alerts service → in-app → SMS → Twilio voice call (press 1)       │
 └───────────────────────────────┬────────────────────────────────────┘
                                 ▼
                       PostgreSQL 17 (Drizzle)
   households · users · consents · conversation_turns · medications
   medication_reports · wellness_events · alerts · notifications · care_events
```

- **Deterministic rules authorise every write.** The model proposes; validated rules decide. Ambiguous medicine, date or time leads to a question, not a guess.
- **Idempotency keys and database uniqueness** prevent duplicate records on retries.
- **No raw audio is stored.** Demo data is synthetic only.
- Stack: Next.js 15, React 19, Tailwind 4, Drizzle ORM, PostgreSQL 17, Vitest, Playwright, Docker Compose. Motion: GSAP and Three.js (the pearl orb).
- More detail: [docs/architecture.md](docs/architecture.md).

## Run it (Docker, no keys needed)

```bash
git clone https://github.com/hemanth-kumar-boddeda/AVoiceAway.git
cd AVoiceAway
docker compose up --build
```

Open **http://localhost:3000**. The database is created and migrated automatically. No `.env` file and no API keys are required.

- `http://localhost:3000/experience`: the three-screen demo (elder, Care Intelligence, family) with pairing.
- `curl http://localhost:3000/api/health`: honest status of the database and each provider (`key not set` / configured).
- Ports: `APP_PORT` (default 3000), `DB_PORT` (default 54329, bound to 127.0.0.1).

**Verified on 30 Nov 2026:** a fresh clone with no `.env` built and started with `docker compose up --build`. Both containers were healthy, migrations ran automatically, `/` and `/experience` returned 200, and `/api/health` reported `db: ok` with every provider `key not set`.

### What works without keys
The landing page, pairing, the three-screen stage, the family dashboard, consent, the care-record views, Call 112 links and health/status. Voice turns return a clear `provider_not_configured` message (for example `SARVAM_API_KEY not set`). Nothing is simulated: there is no fake speech and no fake call.

### What needs your own provider keys
| Capability | Variables |
|---|---|
| Speech in and out | `SARVAM_API_KEY` |
| Conversation replies | `GEMINI_API_KEY` or `ANTHROPIC_API_KEY` (`LLM_PROVIDER` to choose) |
| Optional alternative voice | `ELEVENLABS_API_KEY` (falls back to Sarvam automatically if refused) |
| Family phone call and SMS | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `PUBLIC_BASE_URL` (HTTPS) |

Copy [`.env.example`](.env.example) to `.env` and fill only what you need. `.env` is git-ignored. Speech budgets (`STT_SECONDS_*`, `TTS_CHARS_*`) are enforced before each live call.

## Local development

```bash
npm ci
docker compose up -d db
cp .env.example .env
npm run db:migrate
npm run dev
```

| Check | Command | Last result (30 Nov 2026) |
|---|---|---|
| Types | `npm run typecheck` | clean |
| Unit | `npm run test:unit` | 705 / 705 pass |
| Integration (real Postgres) | `npm run test:integration` | 318 / 319 (one stale message expectation in `speech-budget.test.ts`) |
| End to end (Playwright) | `npm run build && npx playwright test` | experience and voice-UI suites: 12 / 12 pass |
| Live providers | `npm run test:live` | spends real quota; results in `docs/phase-reports/` |

## Repository structure

```
src/app/            pages: landing, /elder, /caregiver, /experience, /pair, API routes
src/server/         voice turn, onboarding, care rules, alerts, providers, auth, db
src/lib/            browser mic session, scene logic
drizzle/            SQL migrations
tests/              unit, integration, e2e (Playwright), live
scripts/            migrate, preflight, gated tunnel, provider checks, evaluation scripts
docs/               architecture, phase reports with measurements, product notes, screenshots
public/             illustrations (Fluent Emoji, MIT), branding
```

## Known limitations

- Tested on **synthetic households only**. No real elder, no clinical setting.
- Measured intent accuracy: **85.7 % on 35 synthetic utterances** (below our own 90 % pilot target). Details in [docs/gitbook/evidence.md](docs/gitbook/evidence.md).
- SMS fails on our trial Twilio account (`provider_rejected`). The family **voice call** and press-1 acknowledgement were verified with a real phone.
- When the family's call is on loudspeaker next to the elder's phone, her microphone can hear it. Keep the devices apart. A software guard is future work.
- The browser must stay open: no background listening, no offline mode, no native app yet.
- The first reply after a cold start can be slow. Routine replies are usually 1–3 s.

## Privacy and emergency limits

- The elder's explicit consent is recorded before the family sees anything. Withdrawal hides everything immediately.
- No raw audio is stored. Records keep short labels, not transcripts, for the family.
- **AVoiceAway is not a medical device and not an emergency service.** It never diagnoses, never advises dosage, never calls 112, and never says help is on the way. Acknowledgement means a family member has *seen* the alert, nothing more.
- Secrets stay server-side and out of Git. Public demos use isolated synthetic households and rate limits.

## Submission checklist (Round 2)

- [x] Public GitHub repository
- [x] Original code written during the event (first commit 27 Nov 2026; roughly 25,000 lines of TypeScript, tests and SQL)
- [x] `docker-compose.yml` with an exposed app port (3000)
- [x] `.env.example` with placeholder values only
- [x] Starts with no `.env` and no API keys (fresh-clone verified)
- [x] Honest "key not set" states. No mock speech or calls presented as real.
- [x] Demo video (2:58, ≤ 2:59): https://youtu.be/2vrjKS6P-3w
- [x] PDF pitch deck: [docs/submission/AVoiceAway-pitch-deck.pdf](docs/submission/AVoiceAway-pitch-deck.pdf) (8 pages, text-selectable; source in `docs/submission/deck/`)

## Licence

MIT. See [LICENSE](LICENSE). Illustrations: Microsoft Fluent Emoji (MIT), see [public/illustrations/ATTRIBUTION.md](public/illustrations/ATTRIBUTION.md).
