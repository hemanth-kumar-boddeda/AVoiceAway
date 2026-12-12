# Demo runbook: AVoiceAway live demonstration

Written 2026-12-12 from what was actually run on this laptop. Nothing here claims a real phone call happened: **no real call or SMS has been placed.**
Secrets are never printed here; they live in `.env`.

## 0. Verdict at a glance

| Workflow | Verdict | Evidence / what is missing |
|---|---|---|
| Redesigned build (3500) loads, pairs, syncs | **GO** | e2e 73/73 (two stale test expectations updated: heading text, signed-in line on phones); screenshots in `shots/r5/` |
| Language, Talk home, My Day, family screens (en/hi/te, dark) | **GO** | screenshots `shots/r5/02-*, 04-*, 06-*, 08-*`; no horizontal overflow at 320/390/768/1440 |
| Caregiver dashboard before and after consent | **GO** | `03-*`, `09-*` |
| Typed chest pain -> alert -> family alert -> call queued at 5 s | **GO (typed)** | see section 5. A real spoken (microphone) run is **not yet observed** |
| No consent -> alert recorded, family NOT alerted, nothing queued | **GO** | observed (`familyAlerted:false`, no deliveries) |
| SOS button -> caregiver sees it -> "I have seen this alert" -> elder sees "seen, not help is coming" | **GO** | observed end to end (`shots/r5/05-*`) |
| Consent withdrawal hides data at once | **GO** | e2e `acceptance` |
| Spoken multi-intent report (microphone + Sarvam + Gemini) | **NOT VERIFIED** | needs a live rehearsal tonight; typed path is covered by tests |
| **Public HTTPS callback tunnel** | **NO-GO** | `PUBLIC_BASE_URL` (reserved ngrok domain) returns ngrok "endpoint offline" 404. ngrok agent is not running; the Store install cannot be launched from here and no authtoken is on this machine |
| **Real phone call + press-1 acknowledgment** | **NO-GO** | blocked by the tunnel; also needs your explicit approval (section 7) |
| SMS | **NO-GO (known)** | Twilio trial rejects (code 572006); the app records `failed / not_sent`, never "sent" |
| Port 3400 as a telephone demo server | **NO-GO as it runs now** | its process has presenter access OFF (`/api/presenter/session` -> `configured:false`); it needs a restart to load `.env` (needs your approval) |

**Recommendation:** primary = redesigned build on **3500**, fallback = existing candidate on **3400** (untouched). Both use the same code for voice, alerts and telephony. The redesign passes the full suite; 3400 was not re-tested tonight. If you do not approve the look, run the same procedure on 3400 after approving its restart.

## 1. Facts that were checked (no credentials shown)

- `.env` has: Twilio SID, token and from-number; one authorized number; `PRESENTER_TOKEN`; `CRON_SECRET`; `TWILIO_TWIML_MODE=url`; `TELEPHONY_ALLOW_SYNTHETIC=1`; `PUBLIC_BASE_URL` on `*.ngrok-free.dev`.
- Real calls need ALL of: presenter-started household (sign in at `/presenter`), `TELEPHONY_ALLOW_SYNTHETIC=1`, caregiver phone saved **and** listed in `TELEPHONY_AUTHORIZED_NUMBERS`, sharing consent active, a reachable `PUBLIC_BASE_URL` (Twilio fetches TwiML and posts the keypress). Without presenter or an authorized number the call is recorded `failed` with the reason (observed: `blocked_not_presenter_household`).
- Callbacks (`/api/telephony/twiml|gather|status|audio`) verify themselves: Twilio signature, or a per-call HMAC token for trial accounts; anything else gets 403. Behind the access gate they are the only routes reachable without the secret link.
- Scheduler runs in the server process (observed `running:true`, ticking). Standard policy (unchanged in code): first call to one caregiver after **2 min**, all caregivers at **5 min**, "unreached" recorded at **10 min**. SOS **button** queues in-app + first text only and **never calls**; only a **spoken** emergency escalates to calls, and only with consent.
- Supervised demo timing: `DEMO_CALL_AFTER_MS=5000` (first call after 5 s) with `DEMO_TICK_MS=2000`. Set only by `-Supervised` below; product default untouched. Observed: call row appeared within ~12 s.
- Correction: my earlier "blanked" start on 3500 was not blank (PowerShell drops empty variables, Next then read `.env`). Nothing rang because the presenter gate held. `scripts/serve.mjs` now blanks properly; verified `telephony.configured:false` and presenter off.
- Heads-up: households created during testing live in the **same database as 3400** (`avoiceaway`, 24 h expiry, synthetic). The e2e suite uses its own `avoiceaway_e2e`.

## 2. Startup commands (repo = `D:\Projects\AVoiceAway-ws-design`)

```powershell
cd D:\Projects\AVoiceAway-ws-design
# build once (already built as .next-r5c; rebuild only if code changes)
$env:NEXT_DIST_DIR=".next-r5c"; npm run build

# A. SAFE rehearsal (nothing can ring; 5 s timing so you can watch the queue):
.\scripts\start-demo.ps1 -Port 3500 -Dist .next-r5c -Supervised

# B. LIVE phone mode (ONLY after section 7 approval and the tunnel answering):
#    1) tunnel (you):  ngrok config add-authtoken <token>   (once)
#                      ngrok http --url=<your reserved domain from PUBLIC_BASE_URL> 3500
#    2) server:        .\scripts\start-demo.ps1 -Port 3500 -Dist .next-r5c -Telephony -Supervised -Gate
#    -Telephony refuses to start unless PUBLIC_BASE_URL answers. -Gate writes the secret link to %USERPROFILE%\avoiceaway-demo-links.txt
```

Provider health: `http://localhost:3500/api/health` (booleans only).

## 3. URLs (copy-paste; same instance for elder and caregiver = port 3500)

| Purpose | URL | Open on |
|---|---|---|
| Landing | http://localhost:3500/ | laptop, caregiver profile |
| Presenter authorization | http://localhost:3500/presenter | laptop, caregiver profile (type `PRESENTER_TOKEN` from `.env` once) |
| Care Intelligence experience | http://localhost:3500/experience | laptop, caregiver profile |
| Caregiver dashboard | http://localhost:3500/caregiver | laptop, caregiver profile |
| Elder app | http://localhost:3500/elder | laptop, **elder** profile (or phone, see below) |
| Device pairing | http://localhost:3500/pair | the elder profile |
| Provider health | http://localhost:3500/api/health | any |
| Fallback (existing candidate) | http://localhost:3400/ | same arrangement; do not mix households between 3400 and 3500 |
| Mobile HTTPS | `https://<reserved ngrok domain>/?k=<key from the links file>` | phone, **only after the tunnel is up and the phone is physically checked**. Not verified: tunnel is down |

Browser profiles (Chrome): **Profile 1 "Family"** for everything caregiver/presenter; **Profile 2 "Elder"** (a separate Chrome profile, not just another tab) for `/elder`. Cookies are per profile, so the two roles never share a session. Allow the microphone for the elder profile. Both talk to the same server and household because the elder pairs with a code made by the family side.

## 4. Pairing procedure (about 40 s)

1. Family profile: open `/presenter`, sign in (LIVE mode needs this; SAFE rehearsal can skip it).
2. Family profile: open `/experience` -> **Create pairing code**; the one-time code appears (valid 15 min, single use).
3. Elder profile: open `/pair`, type the code, pair. It lands on `/elder` and shows the language picker (nothing speaks before you choose).
4. Family profile: `/caregiver`. It shows the "Your family connection" state with three honest stages until sharing consent is given.
5. Family profile: expand "Text and call alerts: your phone number" and save **the authorized number** (E.164). Any other number is refused for calls.

## 5. Three-minute spoken demo script

| # | You do / say | Expected result |
|---|---|---|
| 1 | Elder: tap **Telugu** (or Hindi/English) | Screen switches language; nothing spoke earlier |
| 2 | Tap **Talk**, say your name when asked, confirm "yes" | Name read back and kept only after yes |
| 3 | Say "yes" to sharing with family | Caregiver screen changes from connection state to the live dashboard (about 1-2 s) |
| 4 | Say: "I took my BP tablet this morning and I am feeling a little tired" | Reply confirms both; caregiver sees "reported taken" for the BP tablet and a little-moment note; wording stays "reported", never "verified" |
| 5 | Elder: tap **My day** | Timeline shows the self-reported dose |
| 6 | Say: "I have chest pain" | Fixed guidance: press red Call 112. Caregiver: red "Emergency alert" banner within seconds, alert card, in-app delivery "Shown on their screen" |
| 7 | Wait 5 s (supervised) | Phone call row appears: SAFE mode shows "Not delivered / blocked"; LIVE mode rings the authorized phone |
| 8 | LIVE only: answer, press **1** | Both apps show "acknowledged" (caregiver card, elder line "A family member has seen the alert. That does not mean help is on the way."). Never says help is coming |
| 9 | Caregiver: tap **I have seen this alert** if the call is not used | Same acknowledged state; elder sees "seen" |
| 10 | Elder: More -> Sharing -> stop sharing | Caregiver data disappears at once and returns to the private state |

Observed on 3500 (SAFE, supervised): steps 1-3 and 5, 9, 10 via real pages/tests; step 6 typed (same urgent detector as speech); step 7 queue observed (`call L1 failed blocked_not_presenter_household`); step 4 spoken path and steps 7-8 LIVE **not observed**.

## 6. Failure recovery

- Elder does not hear/understand: tap **Type instead** (typed path uses the same logic); keep talking after one retry.
- Orb or mic problem: use the form fallback `Use the form instead` during setup; reload `/elder` (session persists).
- Caregiver screen stale banner: it refreshes itself; if "Not up to date" persists, reload.
- Emergency path never depends on the phone call: **Call 112** and **Alert my family** stay on screen on every elder page; the in-app alert always works.
- Phone does not ring: check the card says why (`blocked_*`, `number_not_authorized`, `provider_not_configured`); the honest "Not delivered" is the correct demo. Do not claim a call.
- Rate limit "Too many demo households": use `/presenter` then `/experience` (presenter is not held to the per-network limit) or the saved rehearsal household (`tools/.household`, run `node tools/shots3.mjs`).
- Tunnel down mid-demo: stop LIVE mode, restart SAFE (command A); the story still works with in-app alert and the caregiver "I have seen this" button.
- Rollback to the existing candidate: nothing on 3400 was touched, just use `http://localhost:3400` with `scripts\acceptance-setup.mjs http://localhost:3400` for fresh codes. If 3500 misbehaves: `Get-NetTCPConnection -LocalPort 3500 -State Listen | % { Stop-Process -Id $_.OwningProcess -Force }`. Rolling 3400 back to the earlier build, if ever restarted: `scripts\restart-acceptance.ps1 -Dist .next-final` (needs your approval; not exercised tonight).

## 7. Controlled live telephone acceptance (needs YOUR approval first)

I will not dial until you reply with all three: **(a)** the recipient (confirm it is the one number already in `TELEPHONY_AUTHORIZED_NUMBERS`), **(b)** you accept Twilio's cost (one outbound call of roughly 1 minute; trial accounts also play a Twilio preamble; no SMS will be attempted on purpose, it is expected to fail), **(c)** a time window.

Preconditions: tunnel answering (`curl https://<domain>/api/health` returns 200/401 not ngrok 404); presenter signed in; phone saved on the caregiver; sharing consent given.

1. Start LIVE mode (command B).
2. Pair, give consent, save the authorized number.
3. Elder says "I have chest pain" (spoken).
4. Within ~5-10 s: caregiver banner + alert card; phone rings; answer, listen, press **1**.
5. Pass criteria: caregiver card shows Phone call -> acknowledged (evidence: keypress), elder line shows "seen", and `alert.state = acknowledged`. Fail criteria are recorded as they are; no retry loops, a single attempt per alert (3 max with backoff 30/60/120 s).
6. Shut down: stop LIVE server (restart in SAFE), stop ngrok.

## 8. Outstanding blockers

1. Tunnel: needs your ngrok authtoken/launch (cannot be done from this machine).
2. Your approval for the real call (section 7).
3. Spoken (microphone) rehearsal of steps 2-6 on the demo laptop: not observed by me.
4. Port 3400 restart approval (only if you choose it as the primary).
5. Minor visual defects seen: language picker illustration is smaller than intended on desktop; an open alert compresses the picker on short screens; "నా కుటుంబం" tile label wraps to two lines.
6. The browser console shows one 404 resource and one 403 during the run (not traced); they did not affect behavior.
