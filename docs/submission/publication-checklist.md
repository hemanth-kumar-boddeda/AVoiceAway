# Publication and submission checklist (updated 30 Nov 2026)

**Deadline confirmed by the owner from the authenticated dashboard:** 30 Nov 2026, 11:59 PM IST, one submission only. Official scope: a working voice-first prototype for India with one core flow working end to end, not a full product. (The public page's "29 Nov" is superseded.) Remaining dashboard fields (video limit, repository rules) are still to be read at submission time. Nothing here has been pushed, deployed, uploaded or submitted. Official criteria and weights are unpublished on the public page; no weights are invented anywhere in our documents.

## Repository security: verified locally
| Check | Result |
|---|---|
| Every secret-like value in `.env` (Sarvam, Gemini, ElevenLabs, Twilio SID, token and number, tunnel URL, cron secret, test phone) searched in the current files and all git history | **Not found** (values were not printed) |
| Tracked `.env` files | Only `.env.example` |
| Tracked audio, video, logs, ledger, demo recordings, `.claude/` | None |
| Phone numbers in history | Only fake test numbers (+91987654321x, +91987650000x) |
| `.gitignore` | Covers `.env*`, `node_modules`, builds, test output |
| Tracked files, largest | 1.4 MB screenshot; `.git` is 18 MB |
| Original code | 7,667 lines in `src/`, 7,067 in `tests/`; history starts 27 Nov 2026 |
| `docker-compose.yml` and `Dockerfile` | Present; clean start with no keys observed earlier |

## Needs your decision before publishing
1. **No license file.** A public repo without one is "all rights reserved". Which license, if any, is your choice (and check the event rules). I have not added one.
2. **No git remote is set.** Create the empty public GitHub repository yourself or tell me the URL. Then you approve the push.
3. Untracked and kept out of the commit: `docs/phase-reports/elevenlabs-ledger.json`, `docs/submission/demo-output/` (screenshots and recordings; share them from the folder, do not commit).
4. Re-run the secret scan right before the push.

## Mandatory deliverables (from the brief; official rules still unread)
| Deliverable | Status |
|---|---|
| Public GitHub repository | NOT DONE: needs your approval |
| `docker-compose.yml`, starts with no keys | DONE (observed) |
| README | DONE |
| Demo video, 3:00 or less, YouTube public or unlisted | **NOT DONE**: script ready, needs your recording |
| Text-readable PDF, 10 MB or less | DONE: 13 pages, about 129 KB, text-extractable |
| PDF content: problem, users, sourced market size, dependencies/cost/outage plan, launch plan, actual tests, proposed pilot | DONE |
| Tests, latest (30 Nov, commit 01cc511) | 1,033 checks: 662 unit, 318 integration, 53 end to end (52 passed, 1 skipped by its own midnight guard in `tests/e2e/alerts.spec.ts`). That test failed once at about 21:40 IST on 29 Nov with `unanswered` instead of `shown`. Hypothesis from reading `scheduler.ts`: at that hour other seeded medicine slots are also overdue, so several reminders exist and the test reads an unordered first row, while overdue ones settle to `unanswered` after a 45-minute grace. Not reproduced yet; to be reproduced after the live test. Typecheck clean, lint 0 errors |
| Security incident (30 Nov) | Gate was off for about 10 minutes behind an open tunnel; Twilio variables were also set. Fixed with `scripts/tunnel.mjs`. Twilio call and message logs checked read-only on 30 Nov: 0 calls, 0 messages since 29 Nov. See `security-incident-2026-11-30.md` |
| Wispr Flow evidence | None recorded, none claimed. The event page describes Round 2 as "built by voice"; if the owner really built by dictating with Wispr Flow, log it in `wispr-flow-evidence.md` with dates and a recording. Otherwise say nothing beyond the event name |
| Final judge review | `FINAL-JUDGE-REVIEW.md`: internal rubric 62.7 of 100 (not an official score) |
| Acceptance matrix | `FINAL-ACCEPTANCE.md` |
| Live URL | Optional, not deployed |
| Keep links available through 2 Dec | Your action |
| Official criteria, fields and deadline | **UNVERIFIED**: you read the dashboard |

## On your approval, in this order
1. Add a license (your choice), then secret scan.
2. Push to your empty public repository.
3. Record the video; upload as unlisted.
4. Open the repository and video links in a private window to confirm they work without sign-in.
5. Submit on the dashboard with the exact deadline confirmed.
