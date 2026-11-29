# Publication and submission checklist (29 Nov 2026)

Deadline treated as **29 Nov** until the participant dashboard is confirmed (page says 29 Nov, no time; brief says 30 Nov 11:59 PM IST). Nothing here has been pushed, deployed, uploaded or submitted.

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
| Tests, latest | 797 passing (510 unit, 251 integration, 36 end to end); 1 end-to-end test skipped by its own guard in `tests/e2e/alerts.spec.ts` that skips in the first hour after midnight local time; it passed on earlier runs |
| Live URL | Optional, not deployed |
| Keep links available through 2 Dec | Your action |
| Official criteria, fields and deadline | **UNVERIFIED**: you read the dashboard |

## On your approval, in this order
1. Add a license (your choice), then secret scan.
2. Push to your empty public repository.
3. Record the video; upload as unlisted.
4. Open the repository and video links in a private window to confirm they work without sign-in.
5. Submit on the dashboard with the exact deadline confirmed.
