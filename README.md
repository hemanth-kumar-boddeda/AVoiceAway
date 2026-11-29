# Miles apart. Still together.

A voice-first care companion prototype for elderly Indians living independently, with a family caregiver view. Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon (Round 2, Everyday access track).

> **Status (28 Nov 2026):** Phase 8 submission preparation. Voice, care records, family dashboard, alerts and the UI work end to end on **synthetic speech and synthetic households**; no real elder has used it, and some checks with real people are still open. See [Limits and disclosures](docs/gitbook/limitations.md). 797 automated tests pass.

## For judges (two minutes)
1. `docker compose up --build`, open http://localhost:3000. It starts with **no API keys**.
2. Follow the five numbered steps below (demo household, pair, consent, family view). `curl http://localhost:3000/api/health` shows honest provider status.
3. Read the measured results in [docs/gitbook/evidence.md](docs/gitbook/evidence.md) and the full reports in `docs/phase-reports/`. Every number is labelled with how it was obtained.
4. To hear AVoiceAway you need your own keys (see Voice setup). The project's own speech credits are used up, so the voice is shown in the demo video.
5. More: [GitBook pages](docs/gitbook/README.md), [competitive analysis](docs/gitbook/competitive-analysis.md), [30-day pilot proposal](docs/gitbook/pilot-30-day.md), [judge Q&A](docs/gitbook/judge-qa.md).

**Disclosures.** Phone text messages are not available on our trial Twilio account (a family *call* with press-1 acknowledgement was verified once). Nothing is deployed. Intent accuracy was 85.7% on 35 synthetic utterances, below our own 90% pilot target. Not a medical device; call 112 in an emergency.

## Quick start (Docker)
```bash
docker compose up --build
```
Open http://localhost:3000. No API keys are needed. The status panel shows `SARVAM_API_KEY not set` and `ANTHROPIC_API_KEY not set`.

1. Click **Start synthetic demo as caregiver**. This creates a private household with "Lakshmi (synthetic)" and two synthetic medicines. It expires after 24 h.
2. Click **Pair Lakshmi's phone** to get a one-time code.
3. In another browser or a private window, enter the code under **Pair this device**. That window becomes the elder's screen.
4. On the elder screen, choose **Yes, share with my family**. The caregiver view then shows the medicine schedule. Before consent, it shows nothing.

**Health check:** `curl http://localhost:3000/api/health`

## Voice setup (optional; the app starts without it)
Put your keys in a local `.env` file (git-ignored; see `.env.example`). Never commit keys or paste them into chat or screenshots.

| Variable | Needed for | Default |
|---|---|---|
| `SARVAM_API_KEY` | speaking to AVoiceAway and hearing replies (speech-to-text and text-to-speech) | none: voice is disabled with "key not set" |
| `GEMINI_API_KEY` | AVoiceAway's replies via Google Gemini (has a free tier) | none |
| `ANTHROPIC_API_KEY` | AVoiceAway's replies via Claude (billed separately from a Claude Pro subscription) | none |
| `LLM_PROVIDER` | `anthropic` or `gemini`. Unset: whichever has a key (Anthropic first if both). An explicit choice never silently falls back. | auto |
| `CLAUDE_MODEL` | override the Claude model | `claude-haiku-5-5` |
| `GEMINI_MODEL` | override the Gemini model | `gemini-3.5-flash-lite` |
| `SARVAM_TTS_MODEL` | Sarvam voice model (`bulbul:v4-flash` is experimental) | `bulbul:v3` |
| `SARVAM_TTS_SPEAKER` | Sarvam voice for all languages | `ritu` |
| `SARVAM_TTS_SPEAKER_TE` / `_HI` / `_EN` | per-language voice (needed for v4-flash, whose voices are per language) | none |
| `SARVAM_TTS_PACE` / `SARVAM_TTS_TEMPERATURE` | speaking pace (0.5 to 2) and expressiveness (0.01 to 1); out-of-range values are ignored | Sarvam defaults |
| `GEMINI_THINKING_LEVEL` | `MINIMAL`, `LOW`, `MEDIUM` or `HIGH` (`gemini-3.8-flash` needs at least `LOW`) | `MINIMAL` |
| `DAILY_VOICE_TURN_CAP` | global cap on voice turns per day (cost guard) | `500` |
| `STT_SECONDS_PER_DAY`, `STT_SECONDS_TOTAL`, `TTS_CHARS_PER_DAY`, `TTS_CHARS_TOTAL` | enforced speech budget: seconds of audio sent to speech-to-text and characters sent to text-to-speech, charged atomically before each live call (all-or-nothing, so a refused call spends nothing). When used up, voice says it is resting; typing, Call 112, the alert button and fixed emergency guidance still work. Provider prices are not returned by the API, so these limit usage; the Sarvam dashboard is the source of truth for spend. | `900` / `3600` / `3000` / `6000` |

**Privacy warning for Gemini:** on Google's free tier, prompts and replies may be used to improve Google's products (per Google's pricing page). Use the free tier with **synthetic demo data only**. Real elder or caregiver data needs a paid tier or another provider, and the consent text must say so.

A key being present only shows as "configured". To confirm it works, sign in as the caregiver and press **Check Sarvam and Claude connection**; the status shows "verified" only after real calls succeed. The microphone works on `localhost` or over HTTPS only (not on a phone via a plain LAN IP).

**Ports** can be overridden with `APP_PORT` (default 3000) and `DB_PORT` (default 54329, bound to 127.0.0.1).

### AVoiceAway's voice (ElevenLabs)
AVoiceAway speaks with one fixed female voice, ElevenLabs "Alice" on `eleven_v3_conversational` (provisional, chosen in a listening test). Set `ELEVENLABS_API_KEY` in `.env`; without it Sarvam speaks instead (`TTS_PROVIDER` chooses explicitly). Speech recognition stays Sarvam and conversation stays Gemini or Claude. The voice never switches mid-run: if ElevenLabs fails or its credit guard (`ELEVENLABS_DAILY_CREDITS`, `ELEVENLABS_TOTAL_CREDITS`) is used up, the reply stays on screen with a "voice is resting" note. Fixed emergency guidance can be played from an approved stored recording (`assets/voice/cache/`, made by `scripts/voice-cache.mjs`) and is labelled "Fixed safety guidance". ElevenLabs free-tier audio requires attribution to ElevenLabs and non-commercial use. Voice audio is generated from synthetic demo text only. Details: [docs/phase-reports/phase-2-voice.md](docs/phase-reports/phase-2-voice.md).

### Care records (Phase 3)
AVoiceAway helps keep a simple, honest record. A medicine report is **only what the elder said**, written after they say yes to a spoken question that names the medicine, day and time of day. It is never "verified", and a missing report is never a missed dose. "Did I take my tablet?" is answered from the database with the time. Corrections change a record only after a yes and keep the earlier entry in the history. Symptoms, mood, meals, sleep and activity are saved as short labels. Caregivers read a short summary at `GET /api/care/digest` only after the elder consents; it never includes conversations. Details and limits: [docs/phase-reports/phase-3.md](docs/phase-reports/phase-3.md).

### Family dashboard (Phase 4)
A caregiver sees one day at a glance at `/caregiver`: a grounded summary, each medicine time as "reported taken", "reported not taken" or "no report" (never "missed"), corrections with their history, and short wellness labels. It is built only from stored records, never from conversations, and it updates by itself within about 2 seconds, showing "Reconnecting…" or "Not up to date" honestly when the connection drops. The elder decides what family sees: share at all, and separately medicine reports and wellness notes; withdrawing makes everything disappear at once. Nothing is claimed delivered or acknowledged: notifications, escalation and acknowledgement are Phase 5. Details: [docs/phase-reports/phase-4.md](docs/phase-reports/phase-4.md).

## Local development
```bash
npm ci
docker compose up -d db
cp .env.example .env    # DATABASE_URL for the compose database; AI keys can stay empty
npm run db:migrate
npm run dev
```

## Tests
| Command | What it covers |
|---|---|
| `npm run lint` and `npm run typecheck` | Static checks |
| `npm run test:unit` | Provider status and verification, tokens, cookie flags, WAV encoding, Sarvam and Claude request shapes (stubbed `fetch`), language fallback, prompt safety rules |
| `npm run test:integration` | Real Postgres, disposable `saathi_test` database: constraints, household isolation, invites, sessions, consent, rate limits. Needs `docker compose up -d db`. |
| `npm run test:live` | **Live** check with the keys in `.env`: real Sarvam and Gemini/Claude calls on synthetic speech, with latency. Spends a little quota; not part of the other suites. Writes `docs/phase-reports/live-results.json`. |
| `npm run build` then `npm run test:e2e` | Playwright against the production build and a disposable `saathi_e2e` database. The main server has AI keys forced empty; a second server with **placeholder** keys renders the microphone UI, which is tested with Chromium's fake microphone and mocked `/api/voice/*` responses (no real provider is contacted). |

If Playwright's own Chromium isn't installed, add `PLAYWRIGHT_CHANNEL=msedge` (or `chrome`) to use an installed browser.

To run the e2e suite against an already-running stack, such as Docker, set `E2E_BASE_URL`. Also set `E2E_DATABASE_URL`, which must point at a disposable database because the suite truncates it:
```bash
E2E_BASE_URL=http://localhost:3200 E2E_DATABASE_URL=postgres://saathi:saathi_local_dev@localhost:54330/saathi npx playwright test
```

## Docs
- [CLAUDE.md](CLAUDE.md): product scope, hackathon requirements, safety rules
- [docs/architecture.md](docs/architecture.md): what is built and how it behaves
- [ROADMAP.md](ROADMAP.md): phase status
- [docs/phase-reports/](docs/phase-reports/): evidence per phase

## Safety boundaries (enforced in code, not only in prompts)
- **Medication reports** record what the elder *says*. They're never proof of ingestion. A missing report is never treated as a missed dose.
- **Caregiver access** to care records requires the elder's active consent.
- **No raw audio** is stored. Demo data is synthetic only.
- **Secrets** stay server-side and out of Git. The app starts without any AI credentials.
