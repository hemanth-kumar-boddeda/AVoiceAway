# Sprint log (2026-12-13)

Reported mentor criteria (unconfirmed against the organizer's rubric): build depth 50%, reliability 20%, voice-first experience 15%, user fit 15%.

## T0 baseline: r11 source
- Protected rollback: `D:\Projects\AVoiceAway-ws-design\.next-r11`, BUILD_ID `hzxh-Pj1kkMGwl5eIdcMe`. File hashes (725 files, excluding cache) in `D:\Projects\r11.manifest.sha256`. Never build into it.
- The ws-design tree was dirty when r11 was built (HEAD d667fe3 plus 48 uncommitted paths). No source file is newer than r11's BUILD_ID, so the working tree equals r11's source. Snapshot commit `e17a475` (ref `refs/snapshots/r11-source`, excludes `.next*`, `node_modules`, `.env`).
- Sprint worktree: `D:\Projects\AVoiceAway-sprint`, branch `sprint/base` at `e17a475`. The other checkout (`AVoiceAway-Finale`, uncommitted round-4 changes) is not used.
- r11 run copy: `.next-r11run` (copy of r11, served on port 3100 with Twilio variables blanked so no real call or SMS can fire during verification).
- Baseline on r11 source: typecheck clean; unit 1062/1062 pass; integration 586 pass, **1 fail**, 2 skipped.
  - Failing: `tests/integration/voice-onboarding.test.ts:59` expects the opener not to ask the name; the opener (commit 3e0952c "ask for family-sharing consent by voice") asks "మీ పేరు ఏమిటి అండి?". Present in r11, not caused by the sprint. A decision is needed: fix the test or the opener.

## Multi-intent probe on r11 (live, Gemini free tier, typed, no TTS, no phone)
Script `scripts/live-multi-intent.mjs`, results `docs/phase-reports/live-multi-intent.json`. First run: 2 of 6 passed (Telugu and Hindi "took BP tablet, but dizzy" both recorded after a yes, with the symptom).

| Live case | Result | Classification | Evidence |
|---|---|---|---|
| en: BP tablet + dizzy | asked "did you take it or not" | Gate fragility; live trigger (model left status empty) unconfirmed | RED test 3 reproduces with a scripted empty status |
| te / hi: BP tablet + dizzy | recorded after yes, symptom kept | passes | |
| en: BP and sugar tablet, both taken | "which one?", loops on "yes" | Code limit (by design): two named medicines = ambiguous | RED test 2 |
| en: took BP, did not take sugar | asked "which one?" | Safe clarification, nothing recorded | SAFETY test 1 stays green |
| en: slept badly + two idlis + knee hurts | knee dropped, no error | **Extraction bug**, deterministic | RED test 1: `planWellness` does `notes.slice(0, 3)` BEFORE removing the repeated first note, so a 4-item list loses the third kind |

Not found: quota errors inside these cases, confirmation-state bugs (no medicine ever written without a yes), persistence bugs. A Gemini rate-limit message appeared once in the earlier `live-care-2` run's last turn only (free tier, 15 a minute).

Regression tests: `tests/integration/multi-intent-regression.test.ts`. On r11 source: 3 RED (known bugs), 3 SAFETY green. Run: `npx vitest run --config vitest.integration.config.ts tests/integration/multi-intent-regression.test.ts`.

## Proposed fixes for the sprint (not applied tonight)
1. **Dropped third note** (`src/server/care/service.ts`, `planWellness`): loop over all notes, skip duplicates, stop at 3 kept. About 3 lines. Risk: none for confirmation or consent (wellness is not confirmed).
2. **Empty status on a plain "took"** (`src/server/care/intent.ts`, `gateCare`): when `status` is empty, no negation (`NOT_TAKEN_WORDS`), not a question or hypothetical (`QUESTION`, `NOT_A_REPORT`), and the words contain a first-person past "took/taken/vesukunna/ली/వేసుకున్నాను", set status to `taken`. The person still has to say yes. Before building, confirm from the live model's raw output that status really comes back empty; otherwise this fix targets the wrong thing.
3. **Two medicines, same status** (`planCare` in `service.ts`, plus one phrase in `src/server/care/phrases.ts`, three languages): confirm the first-named medicine and say the other will be asked next. One pending action at a time, no schema change. A same-sentence taken + not-taken stays a clarification.
Order: 1, then 2, then 3. Each lands only when its RED test is green and the three SAFETY tests, `consent*`, `care-claims` and `sos-emergency-consent` stay green.

## Overnight status (2026-12-13)
- First run saved as `docs/phase-reports/live-multi-intent-run1.json`. Quota: the r11 server log shows 2 `unavailable` provider errors (free-tier limit) at 19:23:54 and 19:24:23 UTC, 29 s apart, which fits the script's 25 s retry with the same idempotency key. The reply of every failing case was a real answer (a clarification or a note), not a rate-limit message, so quota does not explain any of the 4 failures.
- The repeat run (cases 1 and 6, twice each) is blocked by the demo endpoint's per-network limit (`retry-after` 2057 s). It resumes by itself and overwrites `live-multi-intent.json`. No other live probes are started.
- Still running, started by this session: r11 copy on port 3100 (`.next-r11run`, Twilio variables blanked) and the repeat probe. r11 itself (`ws-design\.next-r11`) was never written to; check with `sha256sum -c`-style comparison against `D:\Projects\r11.manifest.sha256`.
- Pre-existing, unrelated to this work: `voice-onboarding.test.ts:59` fails on r11 (opener asks the name); decision pending.

## Decisions (owner, 2026-12-13)
- The onboarding opener that asks the name, with AI identity and storage disclosure, is **intentional**. Tomorrow: update `tests/integration/voice-onboarding.test.ts:59` to match it (do not change the opener).
- Repeat probe cancelled; no further live requests tonight. The r11 test server on port 3100 is stopped.
- Order tomorrow: (1) dropped-note bug in `planWellness`, (2) verify the empty-status root cause from the live model's raw output, (3) multiple-medicine confirmation. Safety boundaries unchanged: medicine writes only after a spoken yes, consent, emergency priority.
- r11 is never modified. r12 is promoted only after real-browser verification and green safety regression tests.
