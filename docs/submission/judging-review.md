# Phase 8: judging review, mock judges and red team

Updated 29 Nov 2026 with the official event page. Skills used: `hackathon-grand-prize` (review, redteam, submit routes, judging framework, red-team and checklist references), `competitive-intel`.
> **Superseded in part (30 Nov 2026):** test counts and the "Sarvam credit exhausted" finding below are from 28 to 29 Nov. Current scorecard, deductions and verdict: [FINAL-JUDGE-REVIEW.md](../../FINAL-JUDGE-REVIEW.md). Current acceptance matrix: [FINAL-ACCEPTANCE.md](../../FINAL-ACCEPTANCE.md).

## 0. Official facts ledger (source: https://hackos.scaler.com/wispr/, read 29 Nov 2026)

| Item | Status | Source and note |
|---|---|---|
| Event | FACT: "India Runs on Voice", a Scaler x Wispr Flow hackathon, 5 Nov to 13 Dec 2026 | Official page |
| Track | FACT: five tracks. Ours is **Everyday access**; the page's example is "Hands-free apps for older users" | Official page |
| Round 2, "The build" | FACT: one problem statement, built by voice, solo or up to 3 people, online. **Submit your build on 29 Nov**; shortlist announced 2 Dec; on-campus finale 13 Dec | Official page. **No time or time zone is shown.** |
| **Deadline conflict** | **Our brief says 30 Nov 2026, 11:59 PM IST. The official page says 29 Nov.** Per the framework, apply the stricter date: **treat 29 Nov as the deadline until the round details on your dashboard say otherwise.** | Needs you to read the dashboard now |
| Judging criteria and weights | **NOT on the public page.** The FAQ says criteria and rules are shared in each round's details when it opens. No weights are published there, and none are invented here. The Round 2 details live on your participant dashboard, which I cannot open | Paste them and I re-map this page |
| Submission requirements (repo, video length, PDF size, live URL) | The public page lists none. The values we use (public GitHub, Docker, video 3 minutes or less, PDF 10 MB or less, live URL optional) come from **your brief only**, not the page | Your brief; verify against the dashboard |
| Eligibility | FACT: students and working professionals in India, age 18+, teams up to 3; teams lock after the first submission | Official page |
| Allowed tools | FACT: any Indian language, any editor or AI tool | Official page |
| Prizes | Rs 30 lakh pool across 15 teams, 1st Rs 7 lakh; finale pitch; not scoring criteria | Official page |

**Blockers, CRITICAL until closed:** (1) the 29 vs 30 Nov deadline conflict, (2) the Round 2 criteria and submission rules on the dashboard. Everything below uses the brief's requirements plus the generic criteria in the installed framework, and says so.

## 1. Scorecard against the requirements we do know

Evidence strength: Observed, Measured, Simulated, Estimated, Asserted (framework scale).

| Requirement or likely criterion | State | Evidence (strength) |
|---|---|---|
| Real microphone to multilingual speech to structured intent to validated write to caregiver sync to spoken reply | Built end to end; **only run with synthetic speech and typed input**; real microphone check pending | Measured on synthetic speech; microphone: not run |
| Telugu, Hindi, English, Tenglish, Hinglish | Built; 35 labelled utterances | Measured, synthetic voice only |
| Two events from one sentence (BP tablet + tired) | Built | Automated tests; real speech not tested |
| History answered from the database, not model memory | Built | Tests |
| Emergency: 112 access, auditable alert, no guaranteed response | Built | Tests; **one real call and press-1 observed** |
| Distinguish pending, accepted, delivered, acknowledged, failed | Built | Observed on a real Twilio trial call |
| Consent, household isolation, no raw audio stored, synthetic data only | Built | Tests |
| Starts with no keys, Docker | Built | Observed from a clean clone |
| Routine reply within 3 s | Server side median 1.4 s, p90 2.3 s | Measured, **excludes recording, upload and playback** |
| Public GitHub, README, video, PDF | Drafted in this phase; nothing published | See sections 3 and 5 |
| Round 1 pilot targets (90% intent, etc.) | **Targets only, not results** | Asserted by design |

## 2. Mock judges (simulated reviewers, my own assessment)

These are role-play critiques to find weaknesses. They are not predictions of any official score, and no weights exist to combine them.

**Judge A, eldercare and safety specialist.** Likes: medication reports are "reported, not verified", absence is not "missed", no dose advice (4 of 4 dose requests declined), 112 always one tap away, alerts never say help is coming. Concerns: no real elder has used it; Telugu and Hindi wording is unreviewed by a native speaker; 35 synthetic utterances is a small sample; the emergency detector is keyword based and the fuzzy one covers only chest and breathing words. Verdict: strongest on honesty, weakest on proof with real people.

**Judge B, engineering.** Likes: replaceable provider adapters, idempotency keys and unique constraints, 797 automated tests, clean Docker start, a real bug found and fixed in live testing (trial TwiML), token plus signature on callbacks. Concerns: Sarvam credit is exhausted and ElevenLabs nearly used up, so a judge cannot hear AVoiceAway live; polling every 2 s instead of push; no content security policy; free-tier Gemini may train on prompts; one dependency on a US trial SMS path that India blocks. Verdict: strong, but the live demo path depends on third-party credit.

**Judge C, product and market.** Likes: a clear user pair (elder and family), sourced market size, a concrete 30-day pilot, honest limits. Concerns: the name "AVoiceAway" is also used by an existing listed app ("AVoiceAway AI", Hindi voice companion); family-call-only alerts are limited by Twilio's India rules; no evidence of willingness to pay; Papa (US) and Jeevana (Mumbai) are human companionship services, so they solve a different job (in-person help); AVoiceAway is the complementary voice-first digital companion. Verdict: good problem fit, differentiation needs a one-line answer (see `competitive-analysis`).

## 3. Red-team findings (severity order)

| ID | Severity | Finding | Evidence | Fix / owner | Status |
|---|---|---|---|---|---|
| R1 | CRITICAL | Round 2 criteria and submission rules not seen; **deadline conflict: page says submit 29 Nov, brief says 30 Nov 11:59 PM IST** | Official page 29 Nov | You read the dashboard now; I re-map | OPEN |
| R2 | HIGH | Never tested with a real microphone, real elder, native Telugu/Hindi reviewer, or a real phone browser | Manual checklist all PENDING | You, using `phase-7-manual-checklist.md` | OPEN |
| R3 | HIGH | Judges running the repo get no voice: Sarvam credit exhausted (HTTP 402), ElevenLabs near its cap | Phase 7 log | Top up credit (your approval) or show voice only in the recorded video; README already says the app starts keyless | OPEN |
| R4 | HIGH | Intent accuracy 30 of 35 = 85.7% on synthetic speech is **below the 90% Round 1 target** | `phase-7-utterances.json` | Do not claim the target met; state the number | DISCLOSED |
| R5 | HIGH | SMS cannot be sent on a Twilio trial (templates only; India also needs DLT). Family alert path today is a **call**, verified once | Twilio code 572006 | Disclose; paid account or DLT registration is a post-hackathon decision | DISCLOSED |
| R6 | HIGH | No live HTTPS URL; microphone over HTTPS not verified | Phase 7 report | Needs deployment approval | OPEN |
| R7 | MEDIUM | Name collision with "AVoiceAway AI" | Product Hunt listing | Keep tagline "Miles apart. Still together." prominent; your call on the name | OPEN |
| R8 | MEDIUM | Hindi "हाँ" alone transcribed as Odia script; "that tablet" guessed then confirmed | Phase 7 findings | Disclosed; nothing is stored without a yes | DISCLOSED |
| R9 | MEDIUM | Press-1 acknowledgement on a trial rests on a URL token because Twilio sent no signature there | Phase 7 live result | Disclosed in evidence page | DISCLOSED |
| R10 | MEDIUM | No CSP header; free-tier Gemini privacy | `next.config.ts` | Disclosed; synthetic data only | DISCLOSED |
| R11 | LOW | Spoken wording of the real call not yet confirmed by the phone owner | Pending | You | OPEN |

Readiness verdict: **NOT READY to submit.** Open blockers: R1, R2, R3, R6, R11, plus items that need your approval (push, deploy, upload, submit).

## 4. What each judge can verify in under two minutes

1. `docker compose up --build`, open `localhost:3000`, no keys: the app starts (Observed).
2. `curl /api/health`: honest provider status.
3. Click the synthetic demo, pair, consent, see the family view.
4. Open `docs/phase-reports/phase-7-utterances.json` and `phase-7-twilio-verification.md` for measured and observed results.
5. Run `npm run test:unit` for the first 510 tests with no database.

## 5. Plan to close the gaps (only what is honest and needed)

1. You: paste official criteria. Me: re-map this page.
2. You: 15 minutes of real microphone and phone checks; one native Telugu and one native Hindi reviewer read the screen text.
3. You: decide on topping up Sarvam credit, and on a public deploy.
4. You: record the video using `video-script.md` (or ask me to build it with a render skill, with your approval).
5. You approve: push, deploy, upload, submit. I do none of these on my own.

## Deadline note (29 Nov 2026)
The official page says Round 2 submissions are due 29 Nov, with no time given. The brief says 30 Nov, 11:59 PM IST. We treat **29 Nov** as the deadline until the participant dashboard is confirmed. The dashboard criteria and submission rules have not been read.
