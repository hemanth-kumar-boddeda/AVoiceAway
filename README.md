# Saathi — Always a voice away

A voice-first care companion prototype for elderly Indians living independently, with a family caregiver view. Built for the Scaler × Wispr Flow "Build for Bharat" hackathon (Round 2).

> **Status:** Phase 2 (voice) works end to end against the real Sarvam and Gemini services on synthetic speech (see `docs/phase-reports/phase-2-live.md`). It has **not** been tested with a real human voice, a real microphone or a phone. Saathi can chat by voice or text; it **cannot save medicine reports or contact family yet** (Phase 3). All data is synthetic. This is not a medical device or an emergency service.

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
| `SARVAM_API_KEY` | speaking to Saathi and hearing replies (speech-to-text and text-to-speech) | none: voice is disabled with "key not set" |
| `GEMINI_API_KEY` | Saathi's replies via Google Gemini (has a free tier) | none |
| `ANTHROPIC_API_KEY` | Saathi's replies via Claude (billed separately from a Claude Pro subscription) | none |
| `LLM_PROVIDER` | `anthropic` or `gemini`. Unset: whichever has a key (Anthropic first if both). An explicit choice never silently falls back. | auto |
| `CLAUDE_MODEL` | override the Claude model | `claude-haiku-5-5` |
| `GEMINI_MODEL` | override the Gemini model | `gemini-3.5-flash-lite` |
| `SARVAM_TTS_MODEL` | Sarvam voice model (`bulbul:v4-flash` is experimental) | `bulbul:v3` |
| `SARVAM_TTS_SPEAKER` | Sarvam voice for all languages | `ritu` |
| `SARVAM_TTS_SPEAKER_TE` / `_HI` / `_EN` | per-language voice (needed for v4-flash, whose voices are per language) | none |
| `SARVAM_TTS_PACE` / `SARVAM_TTS_TEMPERATURE` | speaking pace (0.5 to 2) and expressiveness (0.01 to 1); out-of-range values are ignored | Sarvam defaults |
| `GEMINI_THINKING_LEVEL` | `MINIMAL`, `LOW`, `MEDIUM` or `HIGH` (`gemini-3.8-flash` needs at least `LOW`) | `MINIMAL` |
| `DAILY_VOICE_TURN_CAP` | global cap on voice turns per day (cost guard) | `500` |

**Privacy warning for Gemini:** on Google's free tier, prompts and replies may be used to improve Google's products (per Google's pricing page). Use the free tier with **synthetic demo data only**. Real elder or caregiver data needs a paid tier or another provider, and the consent text must say so.

A key being present only shows as "configured". To confirm it works, sign in as the caregiver and press **Check Sarvam and Claude connection**; the status shows "verified" only after real calls succeed. The microphone works on `localhost` or over HTTPS only (not on a phone via a plain LAN IP).

**Ports** can be overridden with `APP_PORT` (default 3000) and `DB_PORT` (default 54329, bound to 127.0.0.1).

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
