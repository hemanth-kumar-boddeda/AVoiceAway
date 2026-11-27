# Saathi — Always a voice away

A voice-first care companion prototype for elderly Indians living independently, with a family caregiver view. Built for the Scaler × Wispr Flow "Build for Bharat" hackathon (Round 2).

> **Status:** Phase 1 (foundation). Voice conversation is **not** available in this build. All data is synthetic. This is not a medical device or an emergency service.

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
| `npm run test:unit` | Provider status, tokens, cookie flags |
| `npm run test:integration` | Real Postgres, disposable `saathi_test` database: constraints, household isolation, invites, sessions, consent, rate limits. Needs `docker compose up -d db`. |
| `npm run build` then `npm run test:e2e` | Playwright against the production build and a disposable `saathi_e2e` database, with AI keys forced empty |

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
