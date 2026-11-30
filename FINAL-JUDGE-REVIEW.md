# AVoiceAway: independent judging-panel review

Reviewer stance: an outside panel, not the developer. Route: `hackathon-grand-prize` /hackathon-review (phases 8 to 12 and 18). Date: 30 Nov 2026, before the owner's live phone test finished. Commit reviewed: 01cc511.

**Skills used or not.** Used: `hackathon-grand-prize` (framework, scorecard, score script), `competitive-intel` (existing competitive analysis reused). Read as method only: apple-design, impeccable, frontend-design, ecc:frontend-a11y principles. **`hackathon-judge-intelligence` is not installed**, so its checks were done manually with the judging framework. The review was NOT built by running webapp-testing or a fresh a11y audit this cycle; the visual judgements come from the screenshots captured earlier today (mocked server replies) and the 12-scene contact sheets, not from a physical device.

## 0. Rubric status

Official judging criteria and weights are **not published** on https://hackos.scaler.com/wispr/ (read 29 Nov 2026; the page says criteria arrive in each round's details). So the rubric below is **INTERNAL**: the 11 equal-weight criteria of the installed framework. Nothing here is an official weight. The portal (needs the owner) may change the emphasis, The Round 2 deadline is now confirmed by the owner from the dashboard: 30 Nov 2026, 11:59 PM IST.

## 1. Scorecard (internal rubric, equal weights)

| Criterion | Score /10 | Confidence | Evidence (verification / proof / medium) | Main deduction |
|---|---:|---|---|---|
| Problem | 8 | M | Elder living apart; family worry; sourced market in the PDF (CORROBORATED, DOCUMENTED) | No real elder or family interviewed; need is argued, not observed |
| Innovation | 7 | M | Truthful closed loop: spoken report, drafts that need a caregiver, "reported not verified", acknowledgement is not proof help is coming (OBSERVED in tests, DOCUMENTED) | Voice companions and eldercare apps exist; the novelty is the safety honesty and Indian-language fit, which a judge must be shown, not told |
| Technical execution | 8 | M | 1,033 automated checks (662 unit, 318 integration, 53 e2e: 52 pass, 1 self-skipped), typecheck clean, 11k lines src and 9k lines tests, adapters, idempotency, household isolation, speech budget (MEASURED, RECORDED in this repo) | Polling not push; one e2e failure unexplained; no CSP |
| Sponsor integration | 3 | M | Wispr Flow: **no usage recorded, none claimed**. Speech is Sarvam, replies Gemini/Claude | The event is Wispr's. The page says Round 2 is "built by voice"; if the owner built by dictating with Wispr Flow that is real evidence, but none is logged. Typing is hidden on the demo stage, so even the dictate-into-box path is not shown |
| UX / design | 6 | L | 12 typography-led scenes on colour fields, large organic orb, no decorative icons (OBSERVED in screenshots, not on a physical phone) | Owner rated the earlier build 4/10 on a phone; the redesign is untested on-device. Care Intelligence and caregiver panels are plain tables and text, not "premium". The scenes share one layout and differ mainly by colour |
| Demo | 5 | L | `/experience` three-panel stage fits 1366x768 and 1920x1080 with no scroll (MEASURED). No recording exists; no full real-voice run reported to me | A judge cannot hear the app without keys; the whole demo depends on live provider credit and a good microphone; first 5 seconds not yet filmed |
| Real-world impact | 6 | M | 30-day, 30-elder pilot is a proposal; Round 1 targets are targets | Zero real users; accuracy 85.7% on 35 synthetic utterances is below the 90% target and must stay disclosed |
| Completeness | 8 | M | Voice onboarding, memory, medicine drafts and verification, family dashboard, alerts, acknowledgement, scheduler | Telephony is disabled for the demo, so "alert delivered to a family phone" is not shown live |
| Reliability | 6 | M | Provider failures handled and tested; offline paths tested | One scheduler e2e failure (cause unknown); a tunnel exposure incident today; real-device mic behaviour untested |
| Pitch | 5 | L | PDF (13 pages) exists but predates the redesign and today's numbers; video not recorded | Stale numbers (797 tests, 29 Nov); no recording; weakest link before submission |
| Memorability | 7 | M | One nameable idea: "Miles apart. Still together." and a truthful alert status ladder | Needs the three-panel stage in motion to land |

**Overall (script, equal weights): 62.7 / 100, "decent submission".** Confidence low to medium: the demo, pitch and UX scores depend on things not yet recorded or tested on a device.

## 2. Deducted points and what would recover them

| Points lost | Why | Recoverable in time? |
|---|---|---|
| Sponsor (about 7 of 10 lost) | No authentic Wispr Flow usage logged | Only truthfully, from the owner's real use. Record a short dictation session and log it; do not claim an integration |
| Demo (about 5 lost) | No recording; voice needs keys and credit | Yes: record the three-panel run with real Sarvam, keep the reserve, add a recorded fallback |
| Pitch (about 5 lost) | PDF stale, video not recorded | Yes: regenerate PDF from current facts, record the video |
| UX (about 4 lost) | Two panels unpolished; phone test pending | Partly: editorial Care Intelligence and a calmer caregiver panel are the highest-leverage changes |
| Reliability (about 4 lost) | Unexplained e2e failure; incident | Yes: diagnose, document |
| Impact (about 4 lost) | No real users | No. State it plainly |

## 3. What separates this from a first-prize submission

1. **A first-prize entry is proven in front of the judge.** Ours is proven in tests. The panel needs one unbroken recording where an elder speaks Telugu, a medicine becomes a draft, a caregiver verifies it, an alert is raised and a caregiver acknowledges, with truthful status text. That recording does not exist yet.
2. **Sponsor story.** The strongest entries make the sponsor's product visible. Ours has none. Even one honest minute of "I built this by voice with Wispr Flow" (if true) changes the score.
3. **Visible intelligence.** Care Intelligence is the panel that should make the AI feel grounded. It shows a profile table and an event list; it does not yet show, per turn, language, what was understood, what was stored and what needs a caregiver.
4. **Evidence with real people.** Even three elders or caregivers trying the phone for two minutes would turn "asserted" impact into "observed". Not possible tonight without the owner.

## 4. Findings

### Critical blockers
| # | Finding | Action | Owner |
|---|---|---|---|
| C1 | **Deadline confirmed (resolved):** owner read the authenticated dashboard: 30 Nov 2026, 11:59 PM IST, one submission; scope is a working voice-first prototype with one core flow end to end. Video limit and repo rules still to be read at submission | Owner reads remaining fields | Owner |
| C2 | **No recorded demo or video.** Nothing a judge can watch | Record after the live test; <= 3 minutes (the 3-minute limit comes from the brief, not the public page) | Owner and me |
| C3 | **Nothing published.** No public GitHub, no license, no git remote | Owner creates the repo; license choice; approval before any push | Owner |
| C4 | **Wispr Flow evidence empty** | Owner supplies real usage; we log it. Otherwise say nothing beyond the event name | Owner |

### High-impact improvements
| # | Finding | Action |
|---|---|---|
| H1 | Care Intelligence is not yet an "explain the care loop" panel | Per-turn cards: language, understood intent, what was stored, caregiver action needed; no raw content |
| H2 | Caregiver panel is plain text blocks | Medicine draft card with a clear "Verify" action, day at a glance, alert state ladder in large type |
| H3 | Pitch PDF and README are stale | Regenerate with current numbers (this cycle) |
| H4 | Real-phone result of the redesigned elder UI unknown | Owner's live test, then fix only what breaks |
| H5 | Unexplained e2e failure | Diagnose (see FINAL-ACCEPTANCE and the scheduler notes) |
| H6 | A judge cannot hear the app without keys | Recorded voice clip in the video; README states this |

### Optional polish
Name and age kinetic reveals; per-scene hero compositions from the storyboard; push instead of 2-second polling; content security policy; a bigger Telugu/Hindi caption screenshot set.

### Unnecessary diversions (do not do)
New features, more languages, a native app, the telephony SMS path, more voice auditions, another full redesign, deploying publicly before the live test, MCP server.

## 5. Specific questions the panel would ask, and the honest answer

| Question | Honest answer today |
|---|---|
| Does it work with a real elder? | Not tested with one. A physical phone test by the owner is in progress |
| Is the medicine data verified? | No. It is the elder's own report; a caregiver verifies prescriptions; absence is never "missed" |
| Does an alert reach a family phone? | A real Twilio call with press-1 was observed once earlier. Telephony is now disabled; do not show it as live |
| How accurate is it? | 85.7% intent accuracy on 35 synthetic utterances: below the 90% Round 1 target |
| Where does Wispr Flow appear? | Nowhere in the product. Evidence only if the owner built by voice with it |
| Why not just use a voice assistant? | Care semantics: draft vs verified, consent-scoped family view, alert status that never over-claims |

## 6. Submission readiness verdict

**NOT READY.** Gate status: G0 BLOCKED (official rules and portal fields unverified), G3 PARTIAL (checks pass, one e2e failure undiagnosed, device test pending), G4 NOT RUN (no timed rehearsals, no recording), G5 NOT READY (no public repo, no license, no video, stale PDF).

Next highest-value action: owner reads the portal, then finish the live test, then record one clean three-panel run.

## 7. Reassessment, 1 Dec 2026 about 02:30 IST (commit 34a549f)

Same internal equal-weight rubric, same script (`score-project.py`). Judging-intelligence skill still not installed; method followed manually. **Score: 65.5 / 100 (was 62.7). Still "decent submission". Not a first-prize score.** Points are given only for what was observed or measured in this cycle.

| Criterion | Before | Now | Evidence for the change, or why it did not move |
|---|---:|---:|---|
| Problem | 8 | 8 | Unchanged. No real elder or family interviewed |
| Innovation | 7 | 7 | Unchanged. The Care Intelligence ledger (language, understood, confirmed, consent, recorded, caregiver action) makes the idea visible but is not a new capability |
| Technical execution | 8 | 8 | 1,033 checks all passing (662, 318, 53) on 1 Dec, tsc clean, lint 0 errors. Still polling, no CSP, one unexplained historical test failure |
| Sponsor integration | 3 | 3 | **No change.** No Wispr Flow usage logged. Needs the owner's real, dated evidence |
| UX / design | 6 | 7 | Care Intelligence now typography-led (Bricolage Grotesque and Instrument Sans) with colour fields that follow the latest real event; elder name and age reveal; caregiver verification card first on the family phone, refreshed when the care feed changes. Seen in screenshots at 1366x768 and 1920x1080 on a mock-provider build. **Not seen on a physical phone** |
| Demo | 5 | 5 | **No change.** Still no recording. I did not run a real-voice end-to-end test: that needs the owner's phone and Sarvam credit. Screenshots used inserted synthetic rows, not live speech |
| Real-world impact | 6 | 6 | Unchanged. Zero real users; 85.7% accuracy below target |
| Completeness | 8 | 8 | Unchanged. Telephony still off, so no live family call |
| Reliability | 6 | 7 | Twilio read-only check: 0 calls, 0 messages. Gate held through a container restart (401 before, during, after). Watchdog cut to 5 s. Scheduler test now pins its slot. **Not proven:** the 29 Nov failure was never reproduced and its cause is unknown; the watchdog reaction to a live recreate was not run; no physical-device test |
| Pitch | 5 | 6 | PDF rebuilt: 15 pages, about 870 KB, text-extractable, current test counts, two real three-panel screenshots with honest captions. **Video not recorded** |
| Memorability | 7 | 7 | Unchanged |

**Remaining deductions that no code change fixes:** no recorded demo (Demo, Pitch), no Wispr Flow evidence (Sponsor, 7 points), no real users (Impact), no physical-device acceptance (UX, Reliability). Recovering the first two needs about an hour of the owner's real work tonight; nothing else here is worth building before the deadline.

### Update, 1 Dec 2026 (after the telephony, moments and stage-layout work)
**Score not changed: 65.5 / 100.** The brief asks to re-score only on genuine new evidence. What is new is code and automated results, not live results, so no points are added.

New and tested by automation only: the access gate now lets Twilio's four self-authenticating callbacks through (unit-tested, 401 for everything else); a synthetic household can ring only numbers on `TELEPHONY_AUTHORIZED_NUMBERS` (integration-tested, fail closed); a Telugu call plays a Sarvam audio clip in a press-1 Gather (TwiML unit-tested, **never heard on a real call**); the tunnel script now stops the app, opens ngrok against nothing, and restarts the app with the gate on, so no configuration change happens behind an open tunnel (syntax-checked, **not run**); the family phone shows "Little moments"; the stage keeps the bottom-right corner free for the presenter camera. Checks: 665 unit, 319 integration, 53 end to end, all passing.

**Not done and not claimed:** a real call to the authorized number; the end-to-end spoken acknowledgement and three-screen update with a real Twilio callback; hands-free correction, interruption and goodbye on a physical phone; persistent memory across paired sessions on a physical phone; a new moment type extracted from stories (the existing wellness labels are re-labelled, not re-extracted, so wedding or missing-granddaughter stories are **not** verified to appear); orb state redesign (unchanged); Design DNA, Genjutsu Cast and GSAP were not used because their provenance was not verified and the existing work did not need them; no recording; no Wispr Flow evidence.

### Update, 30 Nov 2026 late morning IST (commit cdc84c2): stage version 2 and the first tunnel attempts
**Score still 65.5 / 100.** Still no live evidence.

What happened, honestly:
- The first telephony tunnel refused to open (my probe sent an empty body and got a 500); fixed. The second opened, was verified from outside (401 without the key; twiml, gather, status and audio each 403 when unauthenticated; one authorized number in the container). It was later closed by its own watchdog because ngrok answered 404 (endpoint offline), so it failed closed, and the link I had given was dead. It was restarted, then closed on purpose because the key had appeared in chat. **Every start makes a new key; any key shown in chat must be treated as burnt.** No call was placed.
- Moments extraction: real Gemini text calls returned the right notes for lunch, a wedding next Sunday and missing a granddaughter, and nothing for a friend's fever or the weather. Typed text only, not speech.
- Stage version 2: ivory canvas, three larger screens with thin frames, plum Care Intelligence with a recalled-memory line, family screen titled with the confirmed name and without pairing, settings or admin text, a short localized idle line, Setup and Care counters, bottom-right camera corner clear. Checked by screenshots at 1366x768 and 1920x1080 on a mock-provider build only.
- **The scheduler end-to-end test failed again in a full run (about 10:00 IST) and passed in the next full run and alone.** Its error text was not captured. It is intermittent in full runs and unexplained. Not fixed.
- Checks on this commit: 674 unit, 319 integration earlier, 53 end to end (52 passed once, 53 on the rerun).

Not done: the real-voice rehearsal, the Telugu call, press 1, call and speech latency, returning-session greeting, goodbye stopping the microphone, "upcoming plans" as its own section (plans appear only as a short activity note under Little moments), the 2:55 recording, Wispr Flow evidence.

**Submission readiness: NOT READY.** Blockers: video, physical-device acceptance, public repository and license decision, Wispr Flow evidence decision, dashboard fields (video limit, repo rules). Nothing is pushed, deployed or submitted.
