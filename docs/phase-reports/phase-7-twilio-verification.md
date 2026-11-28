# Phase 7: real Twilio verification guide

**Status: BLOCKED until you supply credentials and authorized numbers.** No `TWILIO_*` variables exist in `.env`, so no real call or SMS has been made. The Twilio adapter has only ever run against a test double. Nothing below has been simulated or claimed as working.

Never paste credentials into chat. Put them in `.env` (git-ignored) yourself.

## 1. What you need

| Item | Where | Notes |
|---|---|---|
| Account SID and Auth Token | Twilio Console, Account Info | Secrets. Only in `.env`. |
| A Twilio phone number (voice + SMS) | Console, Phone Numbers | A trial account gives one. |
| 1–2 destination phones you own and may call | Console, Verified Caller IDs | Trial accounts can only reach verified numbers. Verify each by OTP. |
| An https address Twilio can reach | tunnel or deployment | Needed for delivery receipts and "press 1". `localhost` is unreachable. Opening a tunnel or deploying exposes the app publicly: **needs your approval first**. |

Cost: trial credit covers a few calls and SMS. Paid upgrade is **not** needed and will not be done without approval.

India limits you will hit:
- SMS to Indian numbers needs DLT registration. A trial SMS to +91 may be blocked or filtered. Calls work on trial to verified numbers.
- Twilio's built-in voice has no Telugu. Calls are spoken in Hindi or English.

## 2. `.env` lines to add (you fill the values)

```
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM_NUMBER=+1...            # your Twilio number, E.164
PUBLIC_BASE_URL=https://...         # only once you approve a tunnel/deploy
TELEPHONY_ALLOW_SYNTHETIC=1         # lets the synthetic demo household ring YOUR phone
CRON_SECRET=                        # any long random string
```

Restart the app after editing: `docker compose up -d --build app` (or `npm run build && npm start`).

## 3. Test procedure (run after credentials exist)

Use only your own verified numbers. Each step records what Twilio and the app show, not what we expect.

1. Open `/caregiver` on your phone browser (demo household). Save your verified number under contact. Pair a second browser as the elder.
2. **SMS**: on the elder screen press the two-tap alert. Expect an SMS on your phone. Record: arrival time, text content, app state moves `pending → provider_accepted`.
3. **Delivery receipt** (needs `PUBLIC_BASE_URL`): within ~1 minute the app should show `delivered` from Twilio's status callback. Without a public URL it must stay `provider_accepted`. That is correct, not a failure.
4. **Call**: do not acknowledge. At 2 minutes expect one call to the first caregiver, at 5 minutes calls to all, at 10 minutes the alert shows "unreached" if nobody acknowledged.
5. **Press 1**: answer the call, press 1. App state becomes `acknowledged` (needs `PUBLIC_BASE_URL`).
6. **Acknowledge in app**: raise a second alert, tap Acknowledge on the caregiver page. Calls stop.
7. **Failure**: add a wrong number, raise an alert. State must become `failed` with a reason and the elder must still see "call 112".
8. **Consent**: revoke sharing, raise an alert. Medication and wellness details must not appear in the SMS or call.

## 4. What to send back

Per step: pass / fail / not reachable, the time it took, and a screenshot of the alert state. If SMS was blocked by DLT, say so. That is a real finding.

## 5. Live results, 28 Nov 2026 (real Twilio trial account, own verified Indian number, synthetic household)

Setup observed: account Trial, active; inbound tunnel (ngrok free) reached the app; signed Twilio callback accepted (HTTP 200); unsigned or forged callbacks rejected (403); tick endpoint 401 without secret.

| Check | Result |
|---|---|
| SMS | **FAILED at Twilio, HTTP 400, code 572006**: "Trial accounts can only use predefined SMS templates." Saathi records `failed / provider_rejected / not_sent`, not "sent". Trial limitation, not a Saathi fault. |
| Call from Saathi's alert workflow | **FAILED at Twilio, HTTP 400, code 0**: "trial accounts have limited parameter access". Saathi sends the spoken text as inline `Twiml`; the trial rejects that parameter. Saathi records `failed / provider_rejected / not_sent`; the 2-minute escalation to level 1 fired on time (alert `open` -> `escalated`). |
| Call accepted when sent with `Url` + `StatusCallback` (diagnostic probe, Twilio demo message, not Saathi's text) | **Accepted (201), answered, 13 s, completed.** One signed status callback reached `/api/telephony/status`, HTTP 200. Proves the tunnel, signature check and callback path; does not prove Saathi's own call text. |
| Custom TwiML as written by Saathi | **NOT VERIFIED.** Cannot run on this trial as built. |
| Press-1 acknowledgement | **NOT VERIFIED.** Needs Saathi's own TwiML (Gather) to be served. |
| Delivery receipt `delivered` | **NOT VERIFIED** for SMS (SMS rejected). Call callback path verified only for the probe. |
| 5 and 10 minute escalation | Level 1 at ~2 min observed. Later steps not recorded. |
| Elder still told to call 112; no claim of delivery | Verified: elder text says family alert is being attempted, not known to have arrived. |

Finding: trial accounts reject inline `Twiml` and free-text SMS. To make Saathi's calls work on a trial, serve the TwiML from an app URL (`Url=PUBLIC_BASE_URL/...`). That is a code change to the adapter plus one route; **awaiting approval**.
