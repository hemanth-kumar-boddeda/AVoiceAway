# Phase 5: proactive care, emergency alerts, escalation

Branch `phase-4-family` (continued). Status: **built and tested; awaiting your verification. Never run against a real phone.**

## What this phase did and did not prove
| Claim | Evidence |
|---|---|
| A due medicine reminder and a daily check-in are created with every browser closed | Scheduler tick tests with injected clocks (13 tests); in a real browser, a tick called by an external caller created the reminder and the elder's screen showed it; the Docker stack's in-process scheduler ticked every 15 s with no client open (`lastTickAt` advanced) |
| A spoken emergency raises an alert and gives the fixed 112 guidance with no AI or voice provider | Integration tests with the model and the voice both throwing; the **keyless Docker stack** (no AI, voice or phone keys) answered "I have chest pain" with the fixed guidance and an alert in the same response |
| Texts and calls are never reported as sent unless the provider accepted them, and never as delivered without evidence | 32 alert tests; see "Delivery states" |
| **A real text or call was sent** | **No. No Twilio credentials were available. The Twilio adapter was exercised only against a test double of its HTTP API.** |
| Delivery receipts and "press 1" work with Twilio | **Not verified against Twilio.** The signature check follows Twilio's documented HMAC-SHA1 scheme and is tested against our own computation, not a live callback |

## What was built
| Area | Behaviour |
|---|---|
| Scheduler | `runTick()`: create due prompts, settle answered or unanswered ones, escalate, send. Runs in-process every 15 s and from `POST /api/internal/tick` (Bearer `CRON_SECRET`; closed without it). Every step is idempotent (unique keys, leased rows with `FOR UPDATE SKIP LOCKED`), so a repeat or a second instance sends nothing twice. Caregivers see when it last ran |
| Medicine reminders | One per scheduled time of day, created at the earliest scheduled time of that part of the day, naming the medicines the family scheduled. Skipped if the elder already reported them today; not backfilled more than 2 h late. Stored as an assistant turn, so it can be spoken ("Hear it") and the elder's answer continues the normal confirmation flow |
| Wellness check-in | Once a day at 10:00 household time (3 h window), time-of-day greeting, the elder's form of address |
| Elder control | A switch to turn AVoiceAway's own initiative off and on (`proactive_off` consent row) |
| "No response" notices | If nothing is said within 45 min (medicine) or 90 min (check-in), caregivers get an in-app notice and, with a number, a text: "has not responded ... this does not mean a dose was missed". Respects the sharing consent and the elder's hide-medicine / hide-wellness choices |
| Emergency detection | Existing fixed detector, plus explicit requests with no symptom (ambulance, call 112, "I need emergency help", save me, Telugu/Hindi equivalents). A bare "help me" is asked about once ("Do you need urgent help right now?"); an alert is raised only on a plain yes |
| SOS button | Elder page, two taps so a stray touch cannot alert the family; same alert as speech |
| Alerts | One open alert per elder (a second cry reuses it). Needs the elder's sharing consent to notify anyone; without it the alert is recorded and the elder is told the family was not alerted |
| Notifications | In-app to every caregiver, plus a text to each caregiver who saved their own number (international format) |
| Escalation | No acknowledgement: call one caregiver at 2 min; call everyone not reached at 5 min; recorded "unreached" at 10 min, shown on the caregiver screen. Fixed constants in `POLICY` |
| Acknowledgement | A caregiver taps "I have seen this alert" (or presses 1 on the call). The elder is told "a family member has seen it; that does not mean help is on the way". Queued messages stop |
| False alarm | The elder can close an alert. Messages already sent cannot be recalled and the family still sees it was raised |
| Reliable guidance | Detection, guidance, alert creation and the first send never call a model or voice. If the voice service fails, the device reads the same fixed words aloud with its own speech engine and the Call 112 button stays visible. If creating the alert fails (savepoint), the guidance and the turn are still saved |

## Delivery states (the only ones that exist)
| State | Set by | Evidence stored |
|---|---|---|
| `pending` | an alert or reminder miss created the row | none |
| `provider_accepted` | Twilio accepted the request and returned a reference | "accepted"; says so when no receipts can arrive |
| `delivered` | a text: the carrier's delivery receipt. A call: answered (could be voicemail). In-app: the caregiver's own screen reported it | the evidence string |
| `acknowledged` | a person tapped acknowledge, or pressed 1 | "recipient_tap" / "keypress" |
| `failed` | no provider set up, no number, demo household, refused, three tries used, undelivered, not answered, or stopped because someone already saw it | the reason, shown to the caregiver in words |
A state never moves backwards; a late "failed" does not undo a delivery. `escalated` is an alert state, shown with the calls being tried.

## Tests
| Suite | Before | Now |
|---|---|---|
| Unit | 432 | **474** (+42: signature, receipt mapping, adapter errors, emergency and "help me" wording, no promise of help or safety in any sentence) |
| Integration | 172 | **217** (+45: alerts 32, scheduler 13) |
| Browser | 21 | **26** (+5: tick endpoint closed without secret and phone endpoints refuse unsigned requests; SOS to acknowledgement across two browsers; typed emergency with no providers and household isolation; caregiver number format; reminder shown on the elder's screen) |
| **Total** | **625** | **717 pass.** All 625 earlier tests kept and pass. Typecheck clean, lint 0 errors, production build, keyless Docker |

Keyless Docker (`-p avoiceaway-verify`, ports 3200 and 54600 because Windows reserves 54242 to 54341; all provider keys blank): built, migration 0006 applied, demo, pairing and consent worked, an emergency answered with fixed guidance and an alert, the tick endpoint refused a missing secret (401) and accepted the right one (200), the scheduler had run. The stack was stopped, not removed.

## Provider requirements (to make real texts and calls work)
- **Twilio** account SID, auth token and a Twilio phone number: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`.
- **`PUBLIC_BASE_URL`**: a public https address Twilio can reach, for delivery receipts and "press 1". Without it a send stays "handed to the provider" forever and the caregiver screen says delivery cannot be confirmed. Do not tunnel a private environment to get one.
- A Twilio **trial** account can only reach numbers verified in the console, and prefixes the message.
- Texts to Indian numbers normally need sender registration under India's DLT rules. Not tested.
- To try your own number against a demo household, set `TELEPHONY_ALLOW_SYNTHETIC=1`. Without it demo households never ring anything.
- `CRON_SECRET` and an external caller (any cron service) if the host cannot keep the in-process timer alive (serverless).

## Unresolved limitations
1. **No real phone was ever contacted.** Twilio behaviour (status values, signature, `Say` voices, trial limits, DLT) comes from its documentation and a test double. First real run may find differences.
2. **Calls are spoken in English or Hindi.** Twilio's `Say` does not offer Telugu, so a Telugu-speaking caregiver hears English on the call (the text message is in their language).
3. **An answered call counts as "delivered" and cannot tell a person from voicemail.** Only "press 1" or the in-app tap is an acknowledgement.
4. **Reminders reach the elder only when the elder's page is open.** There is no push channel yet (it needs web push keys and a service worker), so a closed phone hears nothing. The family is told "no response" after the grace period, and the notice says whether the reminder was ever shown.
5. **Spoken emergency detection needs speech recognition.** If Sarvam is down, a spoken emergency is not heard; typing still works and the screen keeps Call 112. The detector is a fixed pattern list: wordings it does not know fall through to the model.
6. Medicine reminders are per part of the day, at the earliest scheduled time in it; two medicines at 08:00 and 08:30 get one reminder at 08:00.
7. The ladder timings (2, 5, 10 min), retries and the 15 s tick are constants, not settings. One in-process timer per server; several instances are safe but each ticks.
8. Telugu and Hindi wording of every new sentence needs native-speaker review. The browser's own speech engine, used if the voice service fails, was not checked for Telugu quality on a physical phone.
9. A reminder's audio uses voice credits only when the elder taps "Hear it".
10. No physical-microphone test of the new emergency phrases was done; the tests use typed text and the existing detector.
11. Interface is functional, not designed (Phase 6).

## Not done (deferred, as instructed)
Camera recognition, advanced personalization, interface redesign, push notifications, per-medicine reminder times, configurable escalation, Telugu call audio.
