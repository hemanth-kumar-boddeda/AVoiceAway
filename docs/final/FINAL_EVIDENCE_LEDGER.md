# Final evidence ledger (candidate `release-candidate-nh`, 2026-12-11)

Labels: MOCK = fake providers; DB = real Postgres; BROWSER = Playwright, production build, Chromium fake mic; LIVE-SYNTH = real provider, synthetic input; LIVE-HUMAN = real person. **No LIVE-HUMAN result exists yet.**

## Automated results on this candidate
| Suite | Result |
|---|---|
| Unit | 921/921 |
| Integration | 567 passed; the 2 previously "skipped" are the Pipecat bridge tests (skipped unless `PIPECAT_BRIDGE=1`); run with it: **2/2 passed** |
| E2E | 65 passed + the 1 failure fixed (caregiver "Signed in as" hidden below 1180 px); the 4 "did not run" were later tests in the same serial file, `acceptance.spec.ts` now 5/5. Other e2e files were not re-run after the CSS fix (CSS-only change to a hidden element) |
| Typecheck, build | clean |

## Verified (automated, mocked or synthetic)
Pairing, one-time codes, expiry; household isolation; consent withdraw/reauthorize and per-category hiding; SOS independent of routine sharing (in-app, no care data); alert acknowledgement; delivery truth (failed SMS recorded as failed); spoken emergency fixed guidance EN/TE/HI; medicine negation/confirmation/correction/dedupe/other-person; multi-intent; DB-backed history; family sync 12 updates; provider failure creates no records; speech budget refusal; offline; reminders and check-ins via scheduler tick; care report; hands-free loop, barge-in (fake mic).

## Partially verified
- Real Sarvam/Gemini quality: LIVE-SYNTH benchmark only (`audit/voice-benchmark/REPORT.md`); recall answers are model behaviour and were wrong once.
- Barge-in on v4 Flash: harness artifact explained, real-human not verified.
- Check-ins on a sleeping host: in-process timer only.
- Emergency audio fallback: code present, no approved recordings.

## Unverified
Real microphone with a person (Mac, Pixel); audible replies on devices; physical iPhone; real SMS or phone calls on this release; Docker (podman here); hosted deployment of this release; proxy headers on Render; native-speaker naturalness scores; screen reader.

## Future (disclosed roadmap, not built)
Native Android background listening, offline emergency phrase recognition, cellular SMS fallback, camera medicine identification, pilot targets (90% / 85% ...), family voice notes, phone-call channel.

## Telephony: historical vs current (correction)
- **Historical, owner-reported:** on 28 Nov a real call to the owner's phone was demonstrated in the Round 2 recorded demo with "press 1" acknowledgement (LIVE-HUMAN, on the submitted code `a70939e`, outside this repo's evidence).
- **Current, unverified:** on this candidate telephony is exercised only with a test double. No Twilio credentials are configured, no real call or SMS has been sent, trial SMS is known to fail. The finale stance: calls and SMS are OFF; family notification is in-app. Never claim "calls the family" for this release; say "the Round 2 demo showed a real call; this build ships with calls disabled".
