# Requirement matrix (started 2026-12-11, candidate `release-candidate-nh`)

Round 1 proposal ("Saathi - Always a voice away") is NOT in the repository. Round 1 rows are **recovered from secondary sources** (Round 2 deck, README, ROADMAP, `FINALE_ACCEPTANCE.md` section 1) and labelled R1*. Evidence labels as in `FINALE_ACCEPTANCE.md`: MOCK (fake providers), DB (real Postgres), BROWSER (Playwright, fake mic), LIVE-SYNTH (real provider, synthetic input), LIVE-HUMAN (real person). Nothing is LIVE-HUMAN yet.

Status: **Done** = implemented and automated evidence passes on this candidate. **Partial** = works with a stated limit. **Missing** = not built. **Roadmap** = disclosed as future.

| ID | Promise | Source | Status | Evidence on this candidate | Gap |
|---|---|---|---|---|---|
| R1-1 | Natural multilingual voice (Te, Hi, En, Tenglish, Hinglish) | R1* deck p3 | Partial | LIVE-SYNTH only (benchmark `audit/voice-benchmark/REPORT.md`) | Naturalness never scored by a native human; Group A |
| R1-2 | Medicine report and history from records, not model memory | R1* | Done | DB integration care/med tests; LIVE-SYNTH typed | Recall wording is model behaviour; Group B |
| R1-3 | Consent-based family updates, withdraw hides data | R1* | Done | DB consent, alert-consent, care-version-consent | Phone N10 not run |
| R1-4 | Emergency alert + acknowledgement | R1* | Done (in-app) / Partial (SMS, call) | DB alerts, alert-truth, sos-emergency-consent (11) | Real SMS/call never run; trial SMS known to fail |
| R1-5 | Proactive check-ins and reminders | R1* | Partial | DB proactive, e2e my-day / alerts tick | In-process timer sleeps on free hosting; external cron needed |
| R1-6 | Native Android background listening | R1* | Roadmap | none | disclosed future |
| R1-7 | Offline emergency phrase recognition | R1* | Roadmap | none | disclosed future |
| R1-8 | Cellular SMS fallback | R1* | Roadmap | none | disclosed future |
| R1-T | Pilot targets (90% tasks, 90% intent, 85% check-in ...) | R1* | Roadmap | targets only, none measured | not claimable |
| R2-1 | Voice-only setup with consent | deck p3 | Done | e2e voice-onboarding, DB voice-onboarding | real voice onboarding unscored |
| R2-2 | One sentence -> separate records | deck p3 | Done | DB wellness-multi, mixed-report | |
| R2-3 | Self-reported labels; absence never "missed" | deck p3,p6 | Done | DB care-claims | |
| R2-4 | Family adds prescriptions; AI never sets dose | deck p3,p6 | Done | DB med-drafts, care-safety | |
| R2-5 | Spoken help alerts family; press 1 acknowledges | deck p3-4 | Partial | In-app alert and acknowledgement: DB tests. Phone call: shown once in the Round 2 recorded demo (owner-reported, submitted code); on this candidate telephony is a test double and OFF, never run live | Do not claim calling in this release |
| R2-6 | Never "help is on the way"; Call 112 always visible | deck p3,p6 | Done | e2e phase6/alerts, 217 urgent unit tests | |
| R2-7 | Reactive orb, reduced motion, WebGL fallback | README | Done | e2e phase6-theme | NH orb retained |
| R2-8 | One-time-code pairing | deck p7 | Done | DB pairing-*, e2e smoke | |
| R2-9 | Care Intelligence panel | README | Done | e2e experience | |
| R2-10 | Family dashboard, drafts, acknowledgement | README | Done | e2e dashboard | |
| R2-11 | Ambiguity clarification | deck p6 | Done | DB care, med-drafts | |
| R2-12 | DB-enforced speech budget | deck p5 | Done | DB speech-budget, presenter-budget | |
| R2-13 | No raw audio; family sees labels not transcripts | deck p6 | Done | consent tests | |
| R2-14 | Emergency fixed guidance: stored recording + phone voice | deck p5 | Partial | code present; no approved recordings | browser speechSynthesis fallback only |
| R2-15 | Measured stats (85.7% intent, 1.43 s turn) | deck p4 | Partial | measured once on synthetic speech | not re-measured here |
| R2-16 | `docker compose up --build`, no keys | deck p8 | Partial | owner verified 30 Nov; podman here, not run | |
| R2-17 | Hosted live link | deck p1 | Partial | URL up but runs OLD commit (`/presenter` 404) | see deployment blockers |
| R2-18 | Hands-free, interruption, "goodbye" | deck p3 | Partial | e2e voice-handsfree (fake mic) | physical phone unverified; Group A |
