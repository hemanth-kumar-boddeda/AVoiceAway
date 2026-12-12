# Continuity matrix: Round 1 commitments, Round 2 demonstrated, Round 3 today (2026-12-12)

Sources: `docs/final/REQUIREMENT_MATRIX.md`, `docs/final/PRODUCT_LEDGER.md`, `docs/phase-reports/phase-7-twilio-verification.md`, `docs/submission/security-incident-2026-11-30.md`, this session's test runs.
The Round 1 proposal is not in the repository (rows marked R1* are recovered from the deck and README). The `round2-submission` tag does not exist in this clone or on origin (origin heads: `main`, two release branches), so "Round 2" below means what the Round 2 deck/README/video claimed and what the code still does.

Classes: **LV** live verified (real provider or real human/device) · **AT** implemented and automated-tested · **CFG** disabled by configuration · **P** partial · **RG** regressed · **NI** not implemented · **FR** future roadmap (disclosed).

| # | Feature | R1 | R2 demo | Today | Class | Evidence / note |
|---|---|---|---|---|---|---|
| 1 | Natural speech in Telugu / Hindi / English, code-mixed | yes | yes | yes | LV (typed+audio, founder-heard Roopa) / P (naturalness never scored by a native listener) | ledger: median 4.0 s end of speech to reply, p90 8.9 s (22 live turns) |
| 2 | Voice-only setup with consent, form fallback | – | yes | yes | AT | e2e `voice-onboarding`, `phase6`; language picker added in R3 |
| 3 | Name read back and confirmed before it is kept; questions rejected as names | – | – | yes | AT | unit `onboarding`, `acceptance-fixes` ("నా పేరు గుర్తుందా?" never saved) |
| 4 | One sentence → separate records (BP tablet + tired) | – | yes | yes | AT | integration `wellness-multi`, `mixed-report`; e2e |
| 5 | Medicine report is self-reported; absence is never "missed" | yes | yes | yes | AT | integration `care-claims` |
| 6 | Medicine history answered from DB records, not model memory | yes | yes | yes | AT (+ typed live) | integration care/med tests |
| 7 | Caregiver adds prescriptions; AI proposes, never sets dose | – | yes | yes | AT | integration `med-drafts`, `care-safety` |
| 8 | Consent-gated family updates; withdraw hides data at once | yes | yes | yes | AT | e2e `acceptance` (both sessions hid in ~1.2–1.5 s) |
| 9 | Caregiver dashboard: Today, Alerts, Medicines, Sharing, Devices | – | yes | yes | AT | e2e `dashboard`, `caregiver-views` |
| 10 | SOS → in-app alert → caregiver acknowledges; elder sees "seen", never "help is coming" | yes | yes | yes | AT | e2e `alerts`, `finale-ux` |
| 11 | **Real phone call + press-1 acknowledgment** | yes (call/SMS) | **yes, one real call** (owner-reported, recorded) | adapter intact, **OFF** | **CFG** | see Twilio section below |
| 12 | Delivery states pending / accepted / delivered / failed, from signed receipts only | – | yes | yes | AT | unit telephony, integration alert-truth |
| 13 | Signed webhooks, one-notification TwiML token, duplicate-call prevention, authorized-number list | – | yes | yes | AT | unit `telephony`; integration `sos-emergency-consent` |
| 14 | Escalation 2 / 5 / 10 min, "unreached" state | – | yes | yes | AT (accelerated clock) | integration alerts/proactive; 5- and 10-min steps never run on a real phone |
| 15 | SMS | yes | tried | yes | **P**: Twilio trial rejects (code 572006); Indian DLT | verified 28 Nov, recorded as `failed / not_sent` |
| 16 | Morning check-in, medicine reminders, missed-response handling | yes | yes | yes | AT; P (needs the process running, external cron on free hosting) | integration `proactive`, e2e `my-day`, `alerts` tick |
| 17 | Care Intelligence event trace (`/experience`) | – | yes | yes | AT | e2e `experience` |
| 18 | Fixed emergency guidance without an LLM; Call 112 always visible | yes | yes | yes | AT | e2e `phase6`, `alerts`; 217 urgent unit tests |
| 19 | Stored emergency recording | – | claimed | **no recordings exist** | **P** (browser speech fallback only) | do not claim a recording |
| 20 | Offline page with 112 dialer, "family NOT alerted" | – | – | yes | AT | e2e `phase7-offline` |
| 21 | Hands-free, interruption, "goodbye" | – | yes | yes | AT (fake mic) / P (physical phone unverified) | e2e `voice-handsfree` |
| 22 | Spoken app control (open My Day, dark mode, go back) | – | – | yes | AT | unit `app-control` (21) |
| 23 | Speech pace: "fast/normal", persisted | – | – | yes | AT | unit `acceptance-fixes`; real-ear check pending |
| 24 | Reactive orb driven by mic/playback energy, reduced motion | – | yes | yes | AT | e2e `phase6-theme`, `voice-handsfree` |
| 25 | Speculative preparation (`VOICE_STREAMING`) | – | – | built, **default off** | CFG | run D protocol in `docs/voice-perf-ab.md`; no live A/B approved |
| 26 | Speech budget enforced in the database | – | yes | yes | AT | integration `speech-budget`, `presenter-budget` |
| 27 | One-time pairing codes, two independent sessions | – | yes | yes | LV (laptop two-profile) | acceptance setup 12 Dec |
| 28 | Hosted live link (Render) | – | yes | runs an OLD commit; `/presenter` 404 | RG (deployment lag, not code) | needs redeploy, not authorized |
| 29 | Docker `compose up`, no keys | – | yes | yes | AT | owner-verified 30 Nov |
| 30 | Native Android background listening | yes | – | – | FR | disclosed |
| 31 | Offline emergency phrase spotting | yes | – | – | FR | disclosed |
| 32 | Cellular SMS fallback | yes | – | – | FR | disclosed |
| 33 | Pilot targets (90 % task, 85 % check-in …) | yes | – | – | FR | targets only, none measured |
| 34 | Private HTTPS phone demo | – | – | – | NI tonight | `adb` absent; no safe tunnel; laptop two-profile is the fallback |

## Twilio: exact blocker (checked 2026-12-12, no values read or printed)
1. `.env` has **no** `TWILIO_*` lines. The three local app containers have all of `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `PUBLIC_BASE_URL`, `TELEPHONY_AUTHORIZED_NUMBERS` empty. After the 30 Nov exposure incident the credentials were deliberately removed from the environment; they are not on this laptop.
2. Code needs: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` (E.164), `PUBLIC_BASE_URL`, `TWILIO_TWIML_MODE=url`, `TELEPHONY_ALLOW_SYNTHETIC=1`, `TELEPHONY_AUTHORIZED_NUMBERS=<one number>`, `CRON_SECRET`.
3. On a **trial** account Twilio refuses inline TwiML and SMS, so a call needs `TWILIO_TWIML_MODE=url`, and then Twilio itself must fetch `/api/telephony/twiml` and post the keypress to `/api/telephony/gather`: a public HTTPS address is unavoidable for press-1 and receipts. Without it a call can still be placed but can never become "delivered" or "acknowledged by phone" (the app says so honestly).
4. A public address for the live database-backed app is what you ruled out. Options, all needing your decision: (a) a separate throwaway receiver that holds only the one synthetic household, behind the existing `tunnel.mjs` gate; (b) call without callbacks and show only "accepted"; (c) play the recorded Round 2 call as evidence.
5. Authorization needed from you before any real call: the one recipient number, the cost, and the test window.
