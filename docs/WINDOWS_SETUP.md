# Windows setup

Tested on: nothing yet. This guide was written on the Mac and has not been run on Windows. Report any step that fails.

## Install
1. Git for Windows (includes Git Bash).
2. Node.js 22.12 or newer (`node -v`), npm included.
3. Docker Desktop (for Postgres 17) or a local PostgreSQL 17.
4. Optional: Python 3.12 and `uv` for `voice-poc` (not needed for the stable engine); Google Chrome for headed e2e/audio tests; Android platform-tools for `adb`.

## Get the code
```powershell
git clone https://github.com/hemanth-kumar-boddeda/AVoiceAway.git
cd AVoiceAway
git checkout release/finale-windows-handover
git log -1 --format=%H
```

## Configure
```powershell
copy .env.example .env
```
Edit `.env` in an editor. Names only are in Git; get key values from the Sarvam and Google AI Studio dashboards. Leave Twilio variables unset. Never commit `.env`. Set the speech and turn caps (`STT_SECONDS_*`, `TTS_CHARS_*`, `DAILY_VOICE_TURN_CAP`) before any paid call.

## Database
```powershell
docker compose up -d db
$env:DATABASE_URL = "postgres://avoiceaway:<password-from-docker-compose.yml>@127.0.0.1:54329/avoiceaway"
npm run db:migrate
```
Test databases: `node scripts/create-db.mjs` creates `*_test` and `*_e2e` only. Point `DATABASE_URL` (or `E2E_DATABASE_URL`) at them when running those suites.

## Run
```powershell
npm ci
npm run build
npm run start        # http://localhost:3000
```
Development: `npm run dev`. Use `http://localhost`, not a LAN IP, on a phone-on-USB test: microphones need a secure context.

## Verify before any new work
```powershell
npm run typecheck
npm run lint
npm run test:unit
npm run test:integration
npm run test:e2e
```
Record the real counts in `HANDOVER.md` section 4. Do not run `npm run test:live` (spends provider money) without owner approval.

## Behind a TLS-intercepting proxy
Node: `$env:NODE_USE_SYSTEM_CA = "1"`. Python: `$env:SSL_CERT_FILE = "<bundle.pem>"`. Never disable certificate verification.

## Scripts that need work on Windows
| Script | Problem | Replacement |
|---|---|---|
| `scripts/voice-servers.sh` | sources nvm | run `npx next start -p 3000` and `-p 3002` yourself with its env vars |
| `scripts/make-benchmark-audio.sh` | macOS `say` | not needed unless regenerating benchmark audio |
| `scripts/pixel-setup.sh` | bash | run under Git Bash with `adb` on PATH |
| `scripts/acceptance-live.sh`, `scripts/cq-live.sh` | not transferred (Mac paths) | set caps in `.env`, then `npm run start` |
