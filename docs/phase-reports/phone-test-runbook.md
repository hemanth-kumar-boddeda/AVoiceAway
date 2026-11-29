# Physical-phone test: protected temporary tunnel (PREPARED, NOT OPEN)

Status: **closed.** Nothing below has been run. It is opened only after the project owner says so in chat.

## Why a tunnel
Browsers allow the microphone only on HTTPS or localhost. A phone cannot reach `localhost:3000`, so a temporary HTTPS tunnel to this
machine is the only way to run a real-microphone test on a physical phone without deploying.

## Protections (already in the code)
- `src/middleware.ts` access gate: when `ACCESS_GATE_TOKEN` is set, every request needs the secret link once (`?k=<token>`); it then
  sets an httpOnly cookie. Anything else gets a bare 401. Off when the variable is unset (normal local runs and tests).
- Synthetic households only (24-hour expiry). Real households stay disabled. Consent, household isolation, rate limits and the
  Sarvam spend budget (STT seconds, TTS characters; daily and 30-day) all still apply behind the gate.
- No raw audio is stored.

## Steps (after approval)
1. Generate a long random token and put it in `.env` as `ACCESS_GATE_TOKEN` (do not paste it in chat, logs or screenshots).
2. `docker compose up -d app` so the container reads it. Confirm `http://localhost:3000` now answers `401` without the link.
3. Start ONE tunnel to `localhost:3000` (ngrok is installed here: `ngrok http 3000`). Keep the terminal open.
4. Open `https://<tunnel-host>/?k=<token>` on the phone once. Then start the synthetic demo (caregiver) on a second device or tab and
   pair the phone as the elder with the on-screen code.
5. Test one interaction at a time (see below). Watch the Sarvam ledger after each.
6. **Shut down:** Ctrl+C the tunnel, remove `ACCESS_GATE_TOKEN` from `.env`, `docker compose up -d app`, confirm the tunnel host no longer answers.

## Interaction order for the phone
1. Open, tap Talk once, allow the microphone. Orb should move with your voice.
2. On the landing page choose **Start a fresh experience** (empty household, nothing predefined). Pair the phone as the elder and do the spoken setup: language, name (confirm), skip age, address, voice, one medicine, time of day, optionally one person / interest / routine (each kept only after a spoken yes), family, sharing yes. Check the greeting afterwards uses the name you said. In a second tab try **Explore a sample family** to see the populated household; nothing from one appears in the other.
3. Caregiver device: the medicine appears under "Medicines to check" only after sharing; add dose from a (synthetic) prescription. Also try "Fill in what the elder could not say": add a medicine directly and save a (synthetic) family number.
4. Say a care sentence ("I took my morning tablet, I'm feeling tired") and confirm; check the caregiver timeline.
5. Interrupt the reply by speaking; say "goodbye".
6. Emergency: tap Alert my family on the synthetic household (nobody real is contacted).

## Budget
Total Sarvam budget Rs 100; Rs 60 for development and testing, Rs 40 reserved for the demo and contingency. Do not exceed Rs 60
spent in total during all phone testing; stop and compare with the Sarvam dashboard if the local ledger approaches it.
