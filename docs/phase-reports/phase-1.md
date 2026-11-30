# Phase 1 report — Foundation

**Date:** 2026-11-27. **Branch:** `phase-1-foundation`, not committed: the first commit waits for the user's approval, and `git config user.name` / `user.email` are unset.

**Status: implementation complete and verified, including Docker.** The user freed disk space (23 GB free), and the Docker verification below was then run. Every result in this report comes from a command that was actually run.

## What was built
- **Project setup:** Next.js 15.5.29 App Router, React 19.1.10, TypeScript 5.9.3, Tailwind 4.3.5. Every version is pinned exactly, with `package-lock.json`. See `docs/architecture.md`.
- **Database:** PostgreSQL schema (12 tables) and migration `drizzle/0000_init.sql`, applied by `scripts/migrate.mjs`, which is designed to run in the production image.
- **Synthetic demo households:** labelled "(synthetic)", expire after 24 h, purged when the next demo is created.
- **Device sessions:** hashed 256-bit tokens, expiry, revocation, a device list for caregivers.
- **Invitations:** atomic single use, 15-minute expiry, Postgres-backed rate limits on pairing (10 per 10 min per IP) and demo creation (10 per hour per IP).
- **Authorization:** role checks and household isolation (session-derived scoping plus composite foreign keys). Mutating routes check same-origin.
- **Consent:** granted and withdrawn by the elder only. It's enforced for caregivers in both the API and the page.
- **`GET /api/health`:** `db` status plus each provider's `{configured, verified, label}`. Missing keys report `"key not set"`, and a present key is never reported as verified.
- **Pages (temporary UI):**
  - Landing: provider status, start demo, pairing form.
  - Caregiver: consent-gated medicine list, pairing codes, device list and revoke, sign-out.
  - Elder: disabled Talk button with a "not available yet" message, consent controls, a `tel:112` link with a "AVoiceAway does not contact emergency services" note, sign-out.
- **Docker files:** `Dockerfile` (multi-stage, standalone output, non-root, migrations on start) and `docker-compose.yml` (db healthcheck, keys default to empty).

## Commands and observed results
| Command | Result |
|---|---|
| `npm install` (pinned) | added 369 packages. npm warned that 3 esbuild postinstall scripts were not run (npm 11 allowScripts). drizzle-kit worked without them. |
| `npx drizzle-kit generate --name init` | 12 tables → `drizzle/0000_init.sql` |
| `npm run lint` | No output, exit 0 |
| `npm run typecheck` | No output, exit 0 |
| `npm run build` | Compiled. 13 routes, all pages dynamic. |
| `npm run test:unit` | 2 files, **7 passed** |
| `npm run test:integration` | 3 files, **23 passed** (disposable `avoiceaway_test` database) |
| `PLAYWRIGHT_CHANNEL=msedge npm run test:e2e` | **4 passed** (disposable `avoiceaway_e2e` database, production build, AI keys forced empty) |
| `docker compose config --quiet` | Valid |
| DB restart persistence: `docker compose restart db`, then counts in `avoiceaway_e2e` | Before: 1 household, 5 events. After: 1 household, 5 events. |
| Secret scan (grep for `sk-ant-…` and hard-coded `api_key = "…"` in untracked files) | No matches |
| `.claude/skills*` in untracked files | 0 (excluded via `.git/info/exclude`) |

### Docker verification
All of this ran in a disposable Compose project, `-p avoiceaway-verify` with `APP_PORT=3200` and `DB_PORT=54330`, with `ANTHROPIC_API_KEY` and `SARVAM_API_KEY` unset. The developer's `avoiceaway` project and volume were not touched.

| Check | Result |
|---|---|
| `docker compose -p avoiceaway-verify build app` | Image built: `avoiceaway-verify-app`, 348 MB, `node:24-alpine` |
| `docker compose -p avoiceaway-verify up -d` | db reached `healthy`, then app reached `healthy` |
| App log on a fresh database | `[migrate] migrations up to date (223 ms)`, then `Next.js 15.5.29 … Ready in 233ms`. Migrations ran inside the production image. |
| Database after the first start | 12 public tables. 1 row in `drizzle.__drizzle_migrations`. |
| `curl /api/health` | `{"status":"ok","db":"ok","providers":{"sarvam":{"configured":false,"verified":false,"label":"key not set"},"anthropic":{…same…}}}` |
| Landing HTML | Contains `ANTHROPIC_API_KEY not set` and `SARVAM_API_KEY not set` |
| Container environment and user | Both keys empty. Process runs as `node` (non-root). |
| `POST /api/demo`, then `GET /api/care/summary` | `201`, then `403 consent_required` |
| Session cookie over HTTP | `HttpOnly; SameSite=lax`, no `Secure` |
| Session cookie with `x-forwarded-proto: https` | `Secure; HttpOnly; SameSite=lax` |
| `docker compose -p avoiceaway-verify restart` (full stack) | App `healthy` again. Second migrate: `migrations up to date (71 ms)`, a no-op. The same cookie still opens `/caregiver` (Lakshmi (synthetic), consent pending). Households: 1. |
| Playwright against the Docker stack: `E2E_BASE_URL=http://localhost:3200 E2E_DATABASE_URL=…:54330/avoiceaway PLAYWRIGHT_CHANNEL=msedge npx playwright test` | **4 passed**. This exercises the production `node server.js` path. |
| Default e2e re-run after the config change | **4 passed** |
| `npm run lint` / `npm run typecheck` after the change | exit 0 / exit 0 |

The verification stack was **stopped, not removed**. Its containers, its volume `avoiceaway-verify_avoiceaway-db` (synthetic data only) and the image `avoiceaway-verify-app` remain. Remove them only with your approval:
`docker compose -p avoiceaway-verify down -v --rmi local`.

### What the tests prove
- **Migrations:** re-running them is a no-op.
- **Database constraints:**
  - A duplicate active medication report is rejected.
  - A report whose elder belongs to another household is rejected.
  - A second elder in one household is rejected.
  - Idempotency keys are unique per elder, and the same key is allowed across elders.
- **Demo households:** they're labelled synthetic and expire. An expired demo's sessions are rejected.
- **Invitations:**
  - A code redeems once. Of two concurrent redemptions, exactly one wins.
  - Expired, unknown and malformed codes all get the same error.
  - Caregiver codes require a name.
  - Elders can't create invitations, through the API either (403 in e2e).
- **Sessions:**
  - A revoked session stops resolving.
  - A caregiver can't list or revoke another household's devices (404).
  - An elder can revoke only their own session.
- **Rate limit:** the 4th call within a limit of 3 is blocked, and other keys are unaffected.
- **Consent:**
  - Before consent the caregiver gets 403 `consent_required` (service and HTTP).
  - After consent the medicines are visible; after revocation they're blocked again.
  - Only the elder can grant. Granting twice is idempotent. One household's consent doesn't open another.
- **UI (e2e):** the landing page shows `SARVAM_API_KEY not set` and `ANTHROPIC_API_KEY not set`. A reused pairing code shows "not valid". A cross-site POST gets 403.

## Blockers
1. **Git identity is unset**, so commits aren't possible until `git config user.name/user.email` is set. Nothing has been committed.

## Resolved during the phase
- **Disk space.** C: was full (about 30 MB free), which caused `ENOSPC` on the Playwright Chromium download and blocked the Docker build. The user freed space (now about 20 GB free), and Docker was then verified as above.
- **Playwright browser.** Playwright's own Chromium (v1255) was never downloaded. Every e2e run used installed Edge via `PLAYWRIGHT_CHANNEL=msedge`. To use the bundled browser instead, run `npx playwright install chromium`.

## Known limitations
- The default `npm run test:e2e` uses `next start`, which warns under `output: "standalone"`. The production `node server.js` path is covered by the Docker e2e run (`E2E_BASE_URL`).
- Rate limits key on the first `X-Forwarded-For` hop. Behind no proxy, that header can be spoofed, and all clients without it share an "unknown" bucket.
- The pairing UI shows codes as text only. There's no QR code yet.
- Check-ins, alerts, voice and realtime sync aren't implemented; they belong to later phases. The planned lazy check-in evaluation doesn't run while all clients are closed (documented in `docs/architecture.md`).
- The UI is temporary. Final visuals wait for the user's references (Phase 6).
