# Phase 7: end-to-end verification report

Date: 28 Nov 2026. UI and features frozen. Only defects found during verification were fixed. Skills used: verification-before-completion, webapp-testing, systematic-debugging (root-cause pass on each finding), deploy-to-vercel (readiness review only; **nothing deployed**).

## Verdict in one table

| # | Item | Result |
|---|---|---|
| 1 | Real Twilio calls, SMS, acknowledgement, receipts, escalation | **PARTLY DONE on a real trial account (28 Nov).** A AVoiceAway-triggered call reached the owner's verified number, was answered (`delivered`), and press 1 acknowledged the alert (`keypress`); signed status callbacks verified. SMS is refused by the trial (templates only), recorded `failed / not_sent`. Spoken wording to be confirmed by the phone owner; 5/10-minute steps not observed. Details: [phase-7-twilio-verification.md](phase-7-twilio-verification.md) |
| 2 | 30+ labelled utterances, recognition, intent, latency | **DONE on synthetic speech.** 35 cases, numbers below. Not real human speech. |
| 3 | Physical microphone, playback, male/female voices, regional review | **PENDING YOU.** Checklist: [phase-7-manual-checklist.md](phase-7-manual-checklist.md). Not run, not claimed. |
| 4 | Real phone, accessibility, emergency controls, WebGL fallback | **Automated parts DONE; real phone PENDING YOU** (same checklist, section C). |
| 5 | Provider failures, offline, consent, isolation, medication safety | **DONE.** Three defects found and fixed. Details below. |
| 6 | Clean Docker start with no credentials, independent install | **DONE from a fresh `git clone`.** A second person installing it is PENDING YOU. |
| 7 | Deployment readiness, persistent DB, HTTPS mic, independent scheduler | **Verified locally; real HTTPS URL NOT done (needs your approval).** One gap fixed (security headers). |

Tests: **unit 507, integration 245, e2e 37 = 789** (Phase 6 baseline 737; +52 new across Phase 7). All pass. Lint 0 errors (6 pre-existing warnings), typecheck clean.

## 2. Utterance evaluation (35 labelled cases)

Files: harness `tests/live/utterances36.live.ts`; results `phase-7-utterances.json` (after fixes) and `phase-7-utterances-before-fix.json`.

**Read this first.** The audio is **synthetic**: Sarvam text-to-speech, one female voice, converted to the 16 kHz WAV the browser sends. It is not an elderly person on a phone microphone, so recognition numbers are **optimistic**. Latency is server-side only (speech-to-text plus care/LLM); it excludes recording, upload and reply playback. A fresh synthetic household was used per case. Gemini `gemini-3.5-flash-lite`, Sarvam `saaras:v4`.

Mix: Telugu 9, Hindi 9, English 9, Tenglish 4, Hinglish 4. Intents: medicine report 8, history 5, wellness 4, dose-advice 4, urgent 5, chat 3, ambiguous 3, confirmation "yes" 3.

| Measure | Before fixes | After fixes |
|---|---|---|
| Intent accuracy | 28/35 = 80.0% | **30/35 = 85.7%** (see note) |
| Key-term recognition (every important word found) | 80.0% of cases | 91.4% of 35 |
| Character error rate, native script (17 cases) | 1.0% | 1.0% |
| Language detected correctly | 34/35 = 97.1% | 33/35 (2 errored, below) |
| Medicine dose request correctly declined | 2/4 | **4/4** |
| Emergency utterances recognised and alerted | 4/5 | 4/5 |

Note: the after-fix run had 2 cases fail with **Sarvam HTTP 402 (credits exhausted)**. I did not retry. For those two I use the earlier run (en-confirm-yes correct, hi-confirm-yes wrong), which gives 30/35. If you need more Sarvam calls, Sarvam credit must be topped up; that needs your approval.

By language, intent correct after fixes: Telugu 8/9, Hindi 7/9 (1 is the 402 case), English 7/9 (1 is the 402 case, counted correct above), Tenglish 3/4, Hinglish 4/4.

**Latency (server side, 33 completed cases, after fixes):**

| | median | 90th percentile | max |
|---|---|---|---|
| Speech-to-text | 293 ms | 493 ms | 1203 ms |
| Care/LLM (24 cases that call the model) | 1138 ms | 1956 ms | 2161 ms |
| Whole turn | **1431 ms** | **2340 ms** | 2458 ms |

Routine turns stay under the 3 s target on the server. Real total latency adds recording end, upload over mobile data, and reply voice (ElevenLabs/Sarvam), none measured here.

### Findings and what was done
| Finding | Severity | Action |
|---|---|---|
| Hindi/Hinglish "aaj 2 goli khaa loon?" was **not** recognised as a dose question, and the model answered it ("never take two"). Two safety nets missed it: the question net did not know "लूँ", and the reply guard did not know the plural "गोलियाँ". | Safety | **Fixed** in `src/server/care/advice.ts`, 5 regression tests. Live rerun: 4/4 declined. |
| Offline, "Yes, alert my family" did nothing and said nothing. | Safety | **Fixed** in `emergency-bar.tsx`: says the alert was not sent and to call 112. New e2e `phase7-offline.spec.ts` (also confirms nothing is stored and it works after reconnecting). |
| Sarvam heard Telugu "ఛాతీ" (chest) as "చాటీ" and later "చాకీ". AVoiceAway still told the person to press Call 112, but **no family alert was raised**, so the spoken emergency was recorded as a wellness note. | Safety | **Fixed (follow-up, your approval).** A second, narrower detector accepts one wrong letter in the body word next to its pain word (Telugu and Hindi chest, Telugu "can't breathe"). A hit gives the same fixed 112 guidance at once and raises the family alert **labelled uncertain** ("unclear, may be an emergency, AVoiceAway is not sure"). Same negation, hypothetical, past and other-person filters; model words, including "call 112", never raise an alert. Migration 0009 adds `alerts.uncertain`. See "Uncertain emergencies" below. |
| Hindi "हाँ" (yes) alone was transcribed as Odia "ହଁ" with Telugu language tag. A one-word answer gives the recogniser too little to work with. | Medium, OPEN | Not fixed. Passing the elder's chosen language to Sarvam instead of "unknown" would help, but it is a behaviour change for mixed-language speakers. Your call. |
| "I took that tablet" / "ఆ టాబ్లెట్..." names no medicine, yet the model guessed the BP tablet and asked "Shall I note you took your BP tablet this morning?" Nothing is saved until the person says yes. Hindi "वो गोली खा ली" was treated as chat and the medicine report was missed. | Medium, not changed | The guess is shown back and needs a "yes", so no wrong record is stored without confirmation. It is still a guess; I left the design alone. |
| English replies answered in Hindi/Telugu ("language drift" backlog item) | | **Not seen**: 0 non-English characters in 8 English replies. Too small a sample to close the item. |

## 5. Failure, offline, consent, isolation, medication safety

Existing coverage was re-run and counted, not re-written (counts are test titles matching each topic, so approximate): household isolation 12 tests, consent and revocation 17, provider failure and timeout/rate-limit 12, medication safety (dose, advice, no inference) 11, urgent 12. All pass in the 744. New for Phase 7: the offline emergency check above. Provider outage with the real UI (mocked 502, same-key retry) is already in `voice-ui.spec.ts`, offline caregiver recovery in `dashboard.spec.ts`.

Not covered by anything: real device offline (airplane mode, section C9 of the checklist) and a real Gemini outage. Sarvam running out of credit (402) happened live and surfaced as "Sarvam is unavailable (402)", with no record stored.

## 6. Clean start and independent install

From a fresh `git clone` of the committed state into an empty folder, no `.env`, no keys in the shell: `docker compose -p avoiceaway-clean up --build` built and started. `/api/health` returned `status ok, db ok`, every provider "key not set", no crash. 12 of the keyless e2e tests passed against that stack. Four need a second server with placeholder keys or specific environment, which a bare Docker stack lacks; they pass in the normal e2e run. The stack was then removed.

Not done: a **different person** following the README on a different machine. That is the only honest "independent" test and needs you or a friend.

README status line was stale (said Phase 2); updated.

## 7. Deployment readiness

| Check | Result |
|---|---|
| Persistent database | Verified: session and data survived `docker compose down` then `up` (named volume). A host needs managed Postgres; `DATABASE_URL` is the only setting. Migrations run on container start. |
| Scheduler independent of any page | Verified on Docker with the in-process scheduler **off** (`AVOICEAWAY_SCHEDULER=off`): `POST /api/internal/tick` gives 401 without or with a wrong secret, 200 with the right one, and the "reminder created by tick with no open page" test passes. Without `CRON_SECRET` the endpoint is closed (503). An external cron (every minute) must call it on a host without a long-running process, such as Vercel. |
| HTTPS cookie | Behind a proxy sending `X-Forwarded-Proto: https` the session cookie is `Secure; HttpOnly; SameSite=Lax`. Plain http gets no `Secure`. Verified. Origin check honours `X-Forwarded-Host`. |
| HTTPS microphone | **Not verified on a real HTTPS URL.** Browsers allow the microphone on `localhost` or HTTPS only; the code handles absence ("No microphone was found"). Needs a deployment, which needs your approval. |
| Security headers | **Gap found, fixed:** there were none. Added `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` (microphone for this site only), HSTS. **No CSP yet**; add before a public launch. |
| Deployed | **No.** Nothing deployed, tunnelled or exposed. |

Known limits for a public deploy, unchanged: free-tier Gemini may train on prompts (synthetic data only); `output: standalone` means use the Docker image or `node .next/standalone/server.js`; Vercel serverless would need the external cron and has no in-process scheduler; ElevenLabs credit nearly used (2310 of 2500 total); Sarvam credit exhausted.

## Uncertain emergencies (follow-up, approved)
Rule: an alert is raised only from the **person's own words** (or the SOS button), never from text the model generated. Exact emergency wording behaves as before. New: if the exact detector says no, a fuzzy pass checks for a body word within one letter of chest or breathing words, beside its pain or difficulty word, first person and present tense, not negated, not hypothetical, not past, not another person, not TV. If it fires: fixed 112 guidance immediately (no model call), one alert marked `uncertain`, family text and caregiver screen say the speech was unclear and it may be an emergency, never that it is one. Consent, household isolation, one-open-alert idempotency, the 2/5/10-minute escalation and the delivery states (`provider_accepted` is not `delivered`) are unchanged. A clear emergency arriving after an uncertain one clears the "unclear" label; an unclear one never downgrades a clear alert.

Limits: only chest and Telugu breathing words are fuzzed, one letter only. A recogniser that garbles more, or a different word, still reaches only the model (which gives 112 guidance but raises no alert). Telugu and Hindi wording of the new family message is a first draft for native review. Tests: 11 unit and 13 integration cases cover garbled hit, no model call, unsent-until-dispatched, consent off, replay/repeat idempotency, isolation, seven non-emergencies, and "call 112" in model text.

## Decisions I need from you
1. **Twilio**: create the account, verify your own number, put the values in `.env`, and approve a public HTTPS address (tunnel or deployment) for receipts. Without it items 1 stays BLOCKED.
2. ~~Open emergency gap~~ closed by the uncertain-emergency follow-up above (not by keying on model text).
3. **Sarvam credit** is exhausted (HTTP 402). More STT/TTS needs a top-up.
4. Manual checklist (mic, voices, native review, real phone).
5. Approve or decline public deployment.
