# Miles apart. Still together.

A voice-first care companion prototype for elderly Indians living independently, with a family caregiver view. Built for the Scaler × Wispr Flow "India Runs on Voice" hackathon (Round 2, Everyday access track).

> **Status (30 Nov 2026):** Voice, care records, family dashboard, alerts and the UI work end to end on **synthetic households**. No real elder has used it; checks with real people are open. Automated checks on 30 Nov 2026: 695 unit, 319 integration (last full run earlier in the build), 53 end to end. See [FINAL-ACCEPTANCE.md](FINAL-ACCEPTANCE.md) for what is verified by real interaction versus tests only, and [FINAL-JUDGE-REVIEW.md](FINAL-JUDGE-REVIEW.md) for an independent self-assessment including weaknesses. [Limits and disclosures](docs/gitbook/limitations.md).

## For judges (two minutes)
1. `docker compose up --build`, open http://localhost:3000. It starts with **no API keys** and no telephony.
2. Open http://localhost:3000/experience and press **Start the live experience**: three synchronized phones (the elder's voice companion, Care Intelligence, the family dashboard) on one synthetic household, fitting one screen at 1366x768 and 1920x1080. Without keys, voice is disabled and the page says so; typing is hidden on this stage by design.
3. Or follow the numbered steps below (fresh household, pair the elder's phone with a code, consent, family view). `curl http://localhost:3000/api/health` shows honest provider status.
4. Read the measured results in [docs/gitbook/evidence.md](docs/gitbook/evidence.md). Every number is labelled with how it was obtained.
5. To hear AVoiceAway you need your own keys (see Voice setup). Speech is Sarvam (speech to text and text to speech); replies come from Gemini or Claude. A hard speech budget is enforced in the database. The voice is shown in the demo video.
6. More: [GitBook pages](docs/gitbook/README.md), [competitive analysis](docs/gitbook/competitive-analysis.md), [30-day pilot proposal](docs/gitbook/pilot-30-day.md), [judge Q&A](docs/gitbook/judge-qa.md).

**Disclosures.** Phone text messages are not available on our trial Twilio account (a family *call* with press-1 acknowledgement was verified once). Nothing is deployed. Intent accuracy was 85.7% on 35 synthetic utterances, below our own 90% pilot target. Not a medical device; call 112 in an emergency.

## Quick start (Docker, three commands)
```bash
git clone <this repository> && cd avoiceaway
docker compose up --build
# then open http://localhost:3000
```
Optional before judging: `node scripts/preflight.mjs` prints a read-only readiness report (no secrets).
Open http://localhost:3000. No API keys are needed. The status panel shows `SARVAM_API_KEY not set` and `ANTHROPIC_API_KEY not set`.

1. Choose **Start a fresh experience** (an empty synthetic household, no predefined names) or the sample family. Households expire after 24 h.
2. As the caregiver, create an **elder invite code**.
3. On the elder's phone or in another browser or private window, enter the code at `/pair`. That window becomes the elder's voice-only screen: tap Talk once, then only speak. Whatever the elder cannot say (exact dose, phone numbers, prescription check) is left for the caregiver.
4. The elder says yes to sharing with family. Before consent the caregiver sees nothing. Medicines the elder names appear as **drafts** until a caregiver verifies them.
5. `/experience` instead creates one household with both roles in a single browser for the three-panel demonstration.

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

### AVoiceAway's voice (Sarvam by default)
Sarvam speaks by default, with one voice per language and gender set in `SARVAM_TTS_PROFILES` (defaults in `docker-compose.yml`: Telugu female Kavitha and male Shubh, Hindi female Ritu and male Aayan, English female Simran and male Shubh; Tenglish uses the Telugu voice, Hinglish the Hindi voice). The voices were chosen by the owner by listening. Speech is capped in the database (`STT_SECONDS_PER_DAY` and `_TOTAL`, `TTS_CHARS_PER_DAY` and `_TOTAL`). ElevenLabs is an optional alternative, not the default: set `ELEVENLABS_API_KEY` and `TTS_PROVIDER=elevenlabs`.

Optional ElevenLabs details: set `ELEVENLABS_API_KEY` in `.env` (`TTS_PROVIDER` chooses explicitly). Speech recognition stays Sarvam and conversation stays Gemini or Claude. The voice never switches mid-run: if ElevenLabs fails or its credit guard (`ELEVENLABS_DAILY_CREDITS`, `ELEVENLABS_TOTAL_CREDITS`) is used up, the reply stays on screen with a "voice is resting" note. Fixed emergency guidance can be played from an approved stored recording (`assets/voice/cache/`, made by `scripts/voice-cache.mjs`) and is labelled "Fixed safety guidance". ElevenLabs free-tier audio requires attribution to ElevenLabs and non-commercial use. Voice audio is generated from synthetic demo text only. Details: [docs/phase-reports/phase-2-voice.md](docs/phase-reports/phase-2-voice.md).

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
| `npm run test:integration` | Real Postgres, disposable `avoiceaway_test` database: constraints, household isolation, invites, sessions, consent, rate limits. Needs `docker compose up -d db`. |
| `npm run test:live` | **Live** check with the keys in `.env`: real Sarvam and Gemini/Claude calls on synthetic speech, with latency. Spends a little quota; not part of the other suites. Writes `docs/phase-reports/live-results.json`. |
| `npm run build` then `npm run test:e2e` | Playwright against the production build and a disposable `avoiceaway_e2e` database. The main server has AI keys forced empty; a second server with **placeholder** keys renders the microphone UI, which is tested with Chromium's fake microphone and mocked `/api/voice/*` responses (no real provider is contacted). |

If Playwright's own Chromium isn't installed, add `PLAYWRIGHT_CHANNEL=msedge` (or `chrome`) to use an installed browser.

To run the e2e suite against an already-running stack, such as Docker, set `E2E_BASE_URL`. Also set `E2E_DATABASE_URL`, which must point at a disposable database because the suite truncates it:
```bash
E2E_BASE_URL=http://localhost:3200 E2E_DATABASE_URL=postgres://avoiceaway:avoiceaway_local_dev@localhost:54330/avoiceaway npx playwright test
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

## Private phone test over a temporary tunnel
Recording plan: [docs/submission/demo-2m55-runbook.md](docs/submission/demo-2m55-runbook.md). Use `node scripts/tunnel.mjs --out <links-file-outside-the-repo> [--telephony]` (needs ngrok). It stops the app, opens the tunnel against nothing, restarts the app with the gate on, then generates a fresh random access key, recreates the app with the gate on and telephony and real households forced off, proves locally and through the public URL that a request without the key gets 401, and only then writes the private links. A watchdog rechecks every 5 seconds and closes the tunnel on any other answer; on stop it closes the tunnel before turning the gate off. Never expose the app without the gate. Details and limits of the earlier exposure incident: [docs/submission/security-incident-2026-11-30.md](docs/submission/security-incident-2026-11-30.md).

## Wispr Flow
No Wispr Flow usage is claimed in the product. See [docs/submission/wispr-flow-evidence.md](docs/submission/wispr-flow-evidence.md) for what is and is not evidenced.
