# AVoiceAway: handover to Windows development

Written 2026-12-11 on the Mac, which is now retired for this project. Nothing below was re-run for this handover. Every result is taken from the project's own ledgers (`docs/final/`) and is labelled as recorded. Anything not listed as verified is unverified.

See also `FINALE_READINESS.md` (judge-view assessment, demo, go/no-go).

## 1. Exact source version

| Item | Value |
|---|---|
| Source branch (local Mac) | `integrated` |
| Source commit | `4bf7ed9a32f12581bcab1b43c616931282bac856` (merge of `product-complete` into `integrated`) |
| Contains | `release-candidate-nh` (the published `ea938f1`) + `conv-quality` (01920b5) + `product-complete` (3b84d4d) |
| Previously published release | `release/neel-haldi-ea938f1` (`ac34465`, source `ea938f1`) |
| This handover | branch `release/finale-windows-handover`, built on top of the published release |

The Mac history carries a work email in commit metadata, so it is **not** pushed. This branch is the published release plus one new commit with the integrated source tree, using the personal GitHub noreply identity.

### Branch reconciliation
| Local branch | In `integrated`? | Decision |
|---|---|---|
| `conv-quality` | yes | included |
| `product-complete` | yes | included |
| `release-candidate-nh` | yes | included (baseline) |
| `rt-proto` | **no**, 2 commits (b1c4987, 64b22e6) | experimental streaming, default off (`VOICE_STREAMING`). Kept out of the tree. Saved as `docs/experimental/streaming-rt-proto.patch` (src and tests only). It applies cleanly except `src/app/elder/voice-panel.tsx` and `src/app/api/voice/turn/route.ts`, which `integrated` changed; merge those by hand. Benchmark scripts and result logs were dropped (Mac paths, run logs). |
| `finale-experimental` (Sunlit UI) | no | rejected by the owner. Not transferred. |
| `release-candidate` (ivory v8 UI + responsive) | no | superseded by the Neel & Haldi UI. Not transferred. |
| `v8-baseline` | no | historical v8 freeze. Not transferred. |

Uncommitted/untracked on the Mac, not transferred: `scripts/acceptance-live.sh` edit (configurable DB, Mac paths), `audit/allowance-2026-12-11.json`, `audit/timings/*.jsonl`, `audit/finale-after/`, `docs/phase-reports/phase-4-sync-measurements.json` timing churn on `exp`. All are run logs or Mac-specific. Nothing deleted locally.

## 2. Completed features (in this tree)
- Elder voice home: hands-free voice session that lives in the elder layout and survives moves between elder screens; live strip with Stop; bottom navigation (Talk / My day / More).
- Caregiver dashboard with phone bottom tabs; responsive and a11y fixes at 320 px and 200 % text.
- Pairing with one-time codes, household isolation, consent withdraw/reauthorize with per-category hiding, SOS independent of consent.
- Emergency detection (Telugu/English), alerts with delivery receipts, 112 button. Telephony only against a test double.
- Conversation-quality changes: prompt without stock reactions or forced questions, habit-aware replies, 2.5 s hedged Gemini call, one client retry on 503/504 (nothing stored on a timed-out turn), STT stall retry after 6 s, `SPOKEN_MODEL_TIMEOUT_MS` cap, failure logging by stage.
- Spoken app control (open My Day / More / Talk / Home, go back, dark/light/system), closed command list.
- Theme System/Light/Dark; PWA (manifest, icons, offline help page with 112 link, service worker caching only those).
- Hybrid onboarding, memory review/forget, Sarvam STT (`saaras:v4`) and TTS, Gemini (`gemini-3.5-flash-lite` default), speech and turn budgets.

## 3. Outstanding features
- Real-time engine: streaming STT, partial-transcript processing, first-sentence TTS, speculative start. Only the experimental patch exists.
- Android APK / wrapper: not built (needs a public HTTPS URL).
- Offline emergency phrase recognition, background listening, cellular SMS fallback, camera medicine identification.
- Approved emergency audio recordings (fallback code is present, recordings are not).
- Native Telugu/Hindi wording review by a native speaker.

## 4. Verified test results (as recorded, not re-run for this handover)
| Area | Result | Source |
|---|---|---|
| Unit | 950/950 on the conversation-quality build | `docs/final/PRODUCT_LEDGER.md` |
| Integration (real Postgres, scripted providers) | 563 passed after reverting the parallel wellness call; 4 failed before the revert, then 39/39 on re-run of those files | same |
| E2E theme spec | `phase6-theme.spec.ts` 6/6 | same |
| E2E voice continuity | `voice-continuity.spec.ts`, fake mic and mocked voice, recorded as passing | same |
| E2E on the earlier candidate | 65 passed + 1 fixed; `acceptance.spec.ts` 5/5 | `docs/final/FINAL_EVIDENCE_LEDGER.md` |
| Responsive/a11y sweep | 180 combinations (5 widths x light/dark x 100/200 % text), e2e only | `docs/final/PRODUCT_LEDGER.md` |
| Typed soak (real Gemini, no audio) | 44/44 turns over 10 min, median 1.4 s, p90 2.2 s | same |
| v4 emergency turn, real audio, headed Chrome | STT exact, Telugu 112 reply, browser playback fired, 1 alert + 1 in-app notification, no SMS or call | `docs/final/COMPETITION_EXECUTION.md` |

**Not re-run after the final merge** into `integrated`: the full unit, integration and e2e suites. Run them first on Windows (section 9).

## 5. Failed and unverified acceptance gates
Failed:
- Human conversation acceptance was **rejected**: median 4.0 s, p90 8.9 s, max 11.5 s from end of speech to reply (22 turns). Two turns failed as 504 `model_timeout`, one client abort.
- Candidate human session (4 turns): 3.7 / 4.6 / 6.4 / 4.3 s; the next turn failed `model_timeout`. The goal of median under 3 s is **not met** on live audio.
- `tests/e2e/voice-ui.spec.ts:98` was intermittent in the v6 and v7 builds.

Unverified (never run, or not on real hardware):
- Live microphone continuous 5 min / 30+ exchanges / 10 min.
- Pixel / any physical phone, PWA install on a phone, TalkBack/VoiceOver, physical iPhone.
- Real SMS or phone calls on this release (no Twilio credentials configured).
- Native-engine (`voice-poc`) emergency and barge-in live. Not cleared.
- Barge-in on v4 Flash: the earlier "failure" was a harness artifact; the harness was fixed, but no clean live re-run is recorded.
- Docker route (the Mac had no working container machine), Render deployment of this build (hosted copy runs an old commit).
- Real-audio spoken navigation, hybrid onboarding and cross-session recall on a second device.

## 6. Roopa voice configuration
- The owner chose **Roopa** as the preferred voice; Ritu was second. It is **not** the code default (the default is v4 Flash `kavitha_te_conversation`; v3 `ritu` is the fallback profile).
- Roopa = Sarvam `bulbul:v3`, speaker `roopa` (`tools/voice-compare/voices.json`, id `v3-roopa`).
- Select it live: create `tools/voice-compare/choice.json` containing `{"model":"bulbul:v3","speaker":"roopa"}` and start the app with `VOICE_CHOICE_FILE` set to its full path. `src/server/providers/sarvam.ts` reads the file on every reply. The file is git-ignored and was not transferred; recreate it.
- To make Roopa permanent, set it in `SARVAM_TTS_PROFILES` (see `docker-compose.yml`) or the `SARVAM_TTS_MODEL` / `SARVAM_TTS_SPEAKER_*` variables. This change is not made yet.
- A Hindi variant `roopa_hi_companion` (v4 Flash) was auditioned only (`docs/phase-reports/voice-lab-results.json`).
- Voice chooser tool: `node tools/voice-compare/server.mjs` (port 3410).

## 7. Database migrations
- Drizzle SQL migrations `drizzle/0000_init.sql` to `0014_presenter_households.sql`. Apply all with `npm run db:migrate` (runs `scripts/migrate.mjs`; idempotent).
- No new migration was added after `ea938f1`; a database already at `0014` needs nothing.
- `node scripts/create-db.mjs` creates only databases named `*_test` or `*_e2e`. Create other databases yourself.
- A fresh database restarts the speech budget counters at zero: set the caps in `.env`.

## 8. Required environment variable names (values are never in Git)
Copy `.env.example` to `.env` and fill in values yourself.

Core: `DATABASE_URL`, `LLM_PROVIDER`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_HEDGE_MS`, `GEMINI_THINKING_LEVEL`, `GEMINI_CALL_LOG`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `TTS_PROVIDER`, `SARVAM_API_KEY`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_PROFILES`, `SARVAM_TTS_SPEAKER`, `SARVAM_TTS_SPEAKER_EN|HI|TE`, `SARVAM_TTS_MALE_SPEAKER_EN|HI|TE`, `SARVAM_TTS_PACE`, `SARVAM_TTS_TEMPERATURE`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_VOICE_ID_MALE`, `ELEVENLABS_MODEL`, `ELEVENLABS_SPEED`.

Budget caps: `STT_SECONDS_PER_DAY`, `STT_SECONDS_TOTAL`, `TTS_CHARS_PER_DAY`, `TTS_CHARS_TOTAL`, `DAILY_VOICE_TURN_CAP`, `ELEVENLABS_DAILY_CREDITS`, `ELEVENLABS_TOTAL_CREDITS`, `PRESENTER_STT_SECONDS_RESERVE`, `PRESENTER_TTS_CHARS_RESERVE`.

Voice behaviour: `SPOKEN_MODEL_TIMEOUT_MS` (12000 used on stage), `VOICE_END_SILENCE_MS`, `VOICE_BARGE_HOLD_MS`, `VOICE_FAST`, `VOICE_CHOICE_FILE`, `VOICE_ENGINE_LABEL`, `VOICE_TIMING_LOG`.

Deployment/security: `PUBLIC_DEMO`, `PUBLIC_BASE_URL`, `REAL_HOUSEHOLDS_ENABLED`, `ACCESS_GATE_TOKEN`, `PRESENTER_TOKEN`, `CRON_SECRET`, `CLIENT_IP_SOURCE`, `AVOICEAWAY_SCHEDULER`, `AVOICEAWAY_LOG`, `DEMO_TICK_MS`, `DEMO_CALL_AFTER_MS`.

Telephony (leave unset unless calls are approved): `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `TWILIO_TWIML_MODE`, `TELEPHONY_AUTHORIZED_NUMBERS`, `TELEPHONY_ALLOW_SYNTHETIC`.

Natural engine (`voice-poc`): `VOICE_CARE_URL`, `VOICE_POC_PAID`, `VOICE_POC_NATURAL`, `SSL_CERT_FILE` (only behind a TLS-intercepting proxy).

Experimental streaming patch only: `VOICE_STREAMING`, `VOICE_LLM_RPM`.

## 9. Local startup (Windows PowerShell; details in `docs/WINDOWS_SETUP.md`)
```powershell
git clone https://github.com/hemanth-kumar-boddeda/AVoiceAway.git
cd AVoiceAway
git checkout release/finale-windows-handover
npm ci
copy .env.example .env        # then edit .env
docker compose up -d db       # or use a local Postgres 17; compose maps it to 127.0.0.1:54329
npm run db:migrate
npm run build
npm run start                 # http://localhost:3000
```
Checks: `npm run typecheck`, `npm run lint`, `npm run test:unit`, then `npm run test:integration` (needs a database whose name contains `test`) and `npm run test:e2e` (a database name containing `e2e`).

## 10. Remaining provider budget and uncertainty
- All numbers are **estimates**; neither provider dashboard was checked, and no paid runs were authorised for this handover.
- Sarvam: demo database counters TTS 2362/2800 chars and STT 174/480 s at the v8 freeze. Later audition spend about INR 6.9 (2856 chars TTS plus STT). The original balance floor of INR 36 was to be kept. Treat the Sarvam balance as **unknown**.
- Gemini: free tier, 15 requests/min on `gemini-3.5-flash-lite`; earlier paid-estimate cap US$0.50, about US$0.24 estimated spent at that audit. Later usage is in git-ignored logs that were not transferred.
- Rule carried over: no paid or live provider call without fresh owner approval; check balances in the Sarvam and Google dashboards first.

## 11. Remaining competition-critical work
1. Run the full unit, integration and e2e suites on the Windows checkout and record the real numbers.
2. Fix or accept the response-time gap on live audio (median 4.0 s versus the 3 s goal; Gemini tail latency is the cause of the 504s).
3. Human mic run with a real elder-style voice, 5+ minutes, and record the timings.
4. Emergency and barge-in verified live on the primary engine (v4 Flash), with the corrected harness.
5. Decide Roopa as default and make it permanent.
6. Redeploy the hosted demo from this branch (it runs an old commit), then smoke-test `/api/health` and `/presenter`.
7. Demo fallback plan: see `docs/final/DEMO_SCRIPTS.md`, `docs/final/JUDGE_QA_20.md`, `docs/final/RELEASE_RUNBOOK.md`.

## 12. Deployment and rollback
- Hosted demo is on Render free plan (`render.yaml`; 21 s cold start). It is **not** updated by this handover. Steps and the exposure checklist: `docs/final/RENDER_DEPLOYMENT.md`.
- Deploy: set secrets in the Render dashboard (names in section 8), point the service at branch `release/finale-windows-handover`, set `PUBLIC_DEMO=1`, `REAL_HOUSEHOLDS_ENABLED=0`, `TELEPHONY_ALLOW_SYNTHETIC=0`, then run migrations and check `/api/health`.
- Rollback: re-point the service to `release/neel-haldi-ea938f1` (commit `ac34465`), or `main`. Neither is modified by this handover. Database: no migration since `0014`, so no schema rollback.

## 13. Platform notes (Windows)
- Bash scripts that need Git Bash or a PowerShell replacement: `scripts/voice-servers.sh` (sources nvm; start the servers by hand with `npx next start -p 3000` / `-p 3002` and the env vars it sets), `scripts/pixel-setup.sh` (plain `adb`, works under Git Bash).
- `scripts/make-benchmark-audio.sh` uses macOS `say` voices and cannot run on Windows; the fixture `tests/fixtures/fake-speech.wav` is portable. Replace the script if benchmark audio is needed again.
- Not transferred, replace if needed: `scripts/acceptance-live.sh` and `scripts/cq-live.sh` (Mac paths and local database defaults). Equivalent: set the caps in section 8 in `.env`, set `OWNER_APPROVED_SPEND` yourself, start `npm run start`.
- `scripts/tunnel.mjs` and `scripts/public-demo.mjs` read `CLOUDFLARED_PATH` (default: `cloudflared` on PATH).
- Never use `pkill -f 'next start'`-style commands; on Windows stop servers by port.

## 14. Excluded from the transfer
Evidence and run logs (`audit/`, about 550 files), screenshots, recordings, Mac-only scripts, internal Mac-session notes (`CHANGES-MAC.md`, `FINALE*.md`, `FINAL_*`, `JUDGE_*`, and similar), `.env` files, API keys, cookies in `state.json`, git-ignored voice choice and timing logs, the Mac commit history (work email in metadata), and the rejected UI branches.

## 15. Skills
Used this session: the `ponytail` and `caveman` working modes (loaded by hooks). Skills used in earlier sessions were not recorded in the ledgers.
Recommended on Windows: `engineering:deploy-checklist`, `engineering:debug`, `engineering:testing-strategy`, `code-review`, `security-review`, `simplify`, `run` (launch and verify the app), `design:accessibility-review`.

## 16. AI-assisted development disclosure
This project was built with substantial assistance from Claude (Anthropic) through Claude Code. Commits made with its help carry a `Co-Authored-By: Claude` trailer. The owner reviewed and directed the work.
