# AVoiceAway final release runbook (v7, frozen 2026-12-11)

Rollback archive (never overwritten): `<archive-dir>/AVoiceAway-source-mac-v6.zip`, sha256 `cf780c9d526cbe4909239931bbbae04704fed85758c4b0c3d473c75a4f7a520a` (also in `SHA256SUMS`). Final archive: `AVoiceAway-source-mac-v7.zip` in the same folder (sha256 in `SHA256SUMS`).

## 1. Configurations

| Role | Engine | Port | How it differs |
|---|---|---|---|
| **Primary** | v4 Flash for Hindi/English, **Roopa** (`bulbul:v3/roopa`) for Telugu female | 3002 | `SARVAM_TTS_PROFILES` default in `docker-compose.yml` and `render.yaml` (changed 2026-12-12: Telugu female = `bulbul:v3/roopa`; Telugu male `v3/shubh`, Hindi and English voices unchanged). Latency of the Roopa profile is not yet measured live (the 4.94 s v4 figure was for kavitha). |
| **Rollback** | Stable v4 Flash profile | any | Set `SARVAM_TTS_PROFILES` to the `# ROLLBACK (stable v4 Flash)` line in `.env.example` (Telugu female = `bulbul:v4-flash/kavitha_te_conversation`), restart. Checked by `tests/unit/voice-config.test.ts`. Median first sound 4.94 s (n=3). |
| **Fallback** | Stable **v3 Ritu** | 3000 | Default TTS `bulbul:v3` / Ritu. Median first sound 7.02 s (n=7). The only engine with emergency, alert and barge-in run live. |
| Not on stage | Natural (voice-poc) | 3230 | Deferred until after the hackathon. Do not start it. |

Both run the same build and database, the same Gemini model (`gemini-3.5-flash-lite` default) and Sarvam speech-to-text (`saaras:v4`). Spoken-turn limit **`SPOKEN_MODEL_TIMEOUT_MS=12000`** (a cap for failure, not a speed-up).

## 2. Prerequisites (this Mac)
- Node 22.23.5 via nvm (`source ~/.nvm/nvm.sh && nvm use 22`).
- Local Postgres on **5432**: `postgres://avoiceaway@localhost:5432/avoiceaway_demo`. Tests use `avoiceaway_test`, browser tests `avoiceaway_e2e` (port 54329).
- A TLS-intercepting proxy breaks Node: run with `NODE_USE_SYSTEM_CA=1` (keeps verification on). Never disable TLS verification.
- `.env` in the project root holds `GEMINI_API_KEY`, `SARVAM_API_KEY`, `LLM_PROVIDER` and the caps. Never print, copy or archive it.

## 3. Database initialisation
```
cd <repo>
source ~/.nvm/nvm.sh && nvm use 22
export NODE_USE_SYSTEM_CA=1 DATABASE_URL=postgres://avoiceaway@localhost:5432/avoiceaway_demo
node scripts/migrate.mjs          # idempotent; prints "migrations up to date"
```
`scripts/create-db.mjs` only creates `avoiceaway_test` / `avoiceaway_e2e` (it refuses any other name). The demo database already exists; to recreate it use `createdb avoiceaway_demo` yourself first.

## 4. Exact startup
```
cd <repo>
pkill -f "next start" ; true          # stop old servers first
scripts/voice-servers.sh build        # next build, then 3000 (v3-ritu) and 3002 (v4-flash)
```
Without code changes `scripts/voice-servers.sh` (no argument) skips the build. The script exports `SPOKEN_MODEL_TIMEOUT_MS=12000` (override by exporting another value first), `VOICE_TIMING_LOG=audit/timings/timings.jsonl`, and a label per engine. Expect `3000 200` and `3002 200`. Logs: `audit/timings/v3.log`, `v4.log`.

Docker alternative (no calls or SMS possible whatever `.env` holds): `docker compose -f docker-compose.yml -f docker-compose.nocalls.yml up -d --build`. Docker now sets `SPOKEN_MODEL_TIMEOUT_MS` to 12000 (`docker-compose.yml`, added in the post-v7 configuration pass).

## 5. Safe synthetic demo household
Everything is fictional: elder "Lakshmi (synthetic)", caregiver "Ravi (synthetic)", medicines "Amlodipine (synthetic)" (alias "BP tablet") and "Metformin (synthetic)". No real person's data, ever.

1. Open `http://localhost:3002/experience` or `/` and choose the sample household (`POST /api/demo {"kind":"sample"}`; `fresh` starts empty for onboarding by voice).
2. Family page: create a pairing code. Elder device (second browser profile or the phone via the laptop's LAN address): enter the code, accept sharing consent, choose Telugu.
3. Do one throwaway turn (the first reply can be slow), then restart the household from the presenter control for the real run.
4. Say once on stage: "Synthetic demonstration, fictional details only."
Rate limit: 10 demo households per hour per network.

## 6. Provider budget limits (hard stops, no recharge, no autopay)
| Item | Limit | Where |
|---|---|---|
| Gemini | authorised US$0.50 total for the whole project; est. about 0.27 used by 2026-12-11 (ledger `audit/live-spend.json`); **no further paid runs without a new approval** | your Google console is the only truth |
| Sarvam | authorised INR 15 extra plus INR 7; est. INR 6.4 to 8.5 of the last INR 7 spent; keep at least INR 36 of the original balance; **dashboard unchecked** | Sarvam dashboard (you) |
| App caps | `.env`: `STT_SECONDS_PER_DAY=480`, `STT_SECONDS_TOTAL=480`, `TTS_CHARS_PER_DAY=2800`, `TTS_CHARS_TOTAL=2800`, shared by both stable engines (database counters `speech:*`) | `rate_limits` table |
| Check before going on | `psql postgres://avoiceaway@localhost:5432/avoiceaway_demo -c "select key,count from rate_limits where key like 'speech:%'"` | |
A full 5-minute demo costs roughly 120 to 250 TTS characters per reply and 5 to 7 s of speech-to-text per utterance: plan for under 10 spoken turns. When a cap is hit every reply says the voice is unavailable (text still shows). Twilio is not configured locally, so no call or SMS can be sent.

## 7. Network failure handling
- 10 minutes before: tether the laptop to a phone hotspot and keep it connected as a second network. Time one text turn: `curl -s -o /dev/null -w "%{time_total}\n" localhost:3002/api/health` is only the app; to time Gemini do one real typed turn on :3002 and read the turn time on screen. If one model call exceeds 5 s, expect 8-12 s answers: open with the shortest scenes.
- Network drops mid-demo: the app shows an honest offline line, keeps the 112 button, and the fixed emergency guidance can still be spoken by the phone's own voice and shown with the dialer link (only if the page is already loaded). Say plainly: "Recognition and family alerts need the internet; the 112 button does not."
- Provider outage or cap reached: use the typed box (also covered by the app), then the recorded backup video. Never improvise a claim.
- A turn fails ("took too long", HTTP 504): nothing was saved; just say it again. The same idempotency key is reused on retry, so there is never a double record.

## 8. Engine fallback procedure
1. Primary slow or erroring twice in a row: open `http://localhost:3000` (v3) in the same browser. Both engines use the same database and browsers send cookies by host name, not port, so the paired session carries over (same pattern the natural engine used on 3230). Confirm this once in rehearsal; if the session is not accepted, pair again with a new code.
2. If both stable engines fail: typed input on :3000, then the recorded video.
3. Rollback to the frozen build: `unzip AVoiceAway-source-mac-v6.zip` into a **new empty folder**, copy your `.env` there, `npm ci`, `npx next build`, start with the same commands. Never unzip over the working tree.

## 9. Known limitations (state them if asked)
- Latency: 4.5 to 7 s from end of speech to first sound on a good day, up to 14 s when Gemini is slow. Not instant.
- Input in all measurements is synthetic speech through a fake mic; no real elder or phone microphone has been measured.
- Emergency audio and barge-in on v4 Flash are shared code but **not live-verified on v4**; no emergency reply has ever been heard (TTS budget blocked). No stored emergency recording exists; fallback is live TTS, then the phone voice, then on-screen text.
- Contextual recall across turns is unreliable (v3 once right, v4 and natural once wrong).
- A pause inside a sentence may split the turn (extra reply to a fragment on v3).
- It cannot set reminders (and says so), cannot call 112, never states help is coming. SMS is unreliable on the Twilio trial; no calls are made locally.
- A spoken emergency does not notify family if routine sharing was withdrawn; the SOS button does.
- Not a medical device: reports are self-reported and unverified.
- Telugu and Hindi UI and consent wording is machine-drafted, not native-reviewed.
- If speech-to-text stalls past the cap, that turn (even an emergency one) fails; press the red Call 112 button.
- The hosted Render app runs an older commit and is not part of this release.

## 10. Remaining physical acceptance (you, in this order, each stops the demo plan if it fails)
1. Real voice, real phone, :3002: three ordinary turns in Telugu; note first-sound time with a stopwatch. Pass: all three answered, none over 12 s.
2. Emergency on :3002 with `docker-compose.nocalls` semantics (local has no Twilio): say "నాకు ఛాతీలో నొప్పిగా ఉంది". Pass: fixed 112 guidance is **audible**, one alert row and one family notification appear. (Needs approval, about INR 1.)
3. Barge-in on :3002: interrupt a long reply with "ఆగండి". Pass: it stops within about 1 s and listens.
4. Airplane mode mid-conversation, then recovery: honest offline line, no false success.
5. Sarvam dashboard balance and Gemini quota checked; `speech:*` counters read.
6. Rehearse the chosen demo twice on the finale device; keep the recorded video offline on the laptop.
7. 360 px width with large text on the phone: Talk and the red button visible.

## 11. Freeze
No source change after v7. If a physical check fails, switch engine or demo scene per section 8; do not patch.


## Voice overrides (checked 2026-12-12)
No `SARVAM_TTS_*`, `TTS_PROVIDER` or `VOICE_CHOICE_FILE` is set in the Windows `.env` or the shell, so the compose/render default (Roopa) applies. `VOICE_CHOICE_FILE` is a listening-test hook that overrides the Telugu woman on every reply; leave it unset. If Roopa fails the live test, use the rollback row above.
