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

Setup observed: account Trial, active; ngrok free tunnel reached the app; forged or unsigned callbacks rejected (403); tick endpoint 401 without the secret.

### Round 1: inline TwiML (original design)
| Check | Result |
|---|---|
| SMS | **Rejected by Twilio**, HTTP 400, code 572006: "Trial accounts can only use predefined SMS templates." |
| Call with inline `Twiml` | **Rejected by Twilio**, HTTP 400, code 0: "trial accounts have limited parameter access." |
| AVoiceAway's recording | `failed / provider_rejected / not_sent` for both. Nothing was claimed as sent. Escalation to level 1 fired at ~2 min. |

### Fix (approved): `TWILIO_TWIML_MODE=url`
The call carries `Url=PUBLIC_BASE_URL/api/telephony/twiml?n=<notification id>&t=<token>`. Twilio fetches the spoken words when the call is answered. The words are rebuilt from the database (same text source as SMS); nothing in the request changes what is said. Default mode (inline `Twiml`) is unchanged for accounts that allow it.

**Security finding, real:** the first Url-mode attempt returned **403**, because Twilio's TwiML fetch on this trial account arrived with **no `X-Twilio-Signature` header** (user agent `TwilioProxy/1.1`). A route that demanded a signature could therefore never work here. Fix: the URL carries a per-call token, `HMAC-SHA256(auth token, "twiml:" + notification id)`, valid for exactly one notification. Rule on `/twiml` and `/gather`: a signature that is present must be correct; a missing signature is accepted only with a valid token; no token and no signature is refused. The status callbacks on this account **were** signed and are still verified by signature only.

### Round 2: AVoiceAway-triggered call in Url mode
| Check | Result |
|---|---|
| AVoiceAway's alert created, SMS | SMS again rejected by Twilio (trial), recorded `failed / not_sent`. Truthful. |
| Call at escalation | Level-1 call created at ~115 s, accepted by Twilio (`provider_accepted`), answered ~5 s later: `delivered` with evidence "provider receipt: call answered (could be voicemail)". |
| TwiML fetch | `POST /api/telephony/twiml` HTTP 200, no signature, valid token. |
| Press 1 | `POST /api/telephony/gather` HTTP 200 (token). Alert became `acknowledged` by the caregiver; evidence `keypress: pressed 1 during the call`; in-app and call rows both `acknowledged`. Elapsed ~25 s after the call was answered. |
| Status callbacks | Three signed callbacks, all HTTP 200. Twilio recorded the call as completed, 30 s. |
| Dashboard | Caregiver alert list showed each transition above, read from the live API (not mocked). |
| Spoken wording heard on the phone | **To be confirmed by the phone owner.** The server shows Twilio fetched the text and pressing 1 worked; what the voice actually said is not machine-checked. |
| Still not verified | 5- and 10-minute escalation steps; SMS delivery receipt (SMS impossible on trial); `Press 1` voice in Telugu (Twilio has no Telugu voice: English/Hindi only). |

### Limits that remain on a trial account
SMS to free text is refused (templates only; India also needs DLT). Calls reach verified numbers only, play a trial message first, 10 min and 75 min caps. A paid account was not created and nothing was bought.

### Tests after the fix
unit 507, integration 245, e2e 37 = **789** (772 + 17 new: Url mode, token scoping, signature rules, gather acknowledgement, household isolation, uncertain wording, handled alert, failed notification). All pass; lint 0 errors.
