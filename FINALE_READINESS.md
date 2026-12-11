# Finale readiness assessment

Critical-judge view, written from existing source and ledgers (`docs/final/`). Nothing was re-run for this document. No scores, benchmarks or competitor comparisons are invented; where evidence is missing it says so. Numbers are as recorded in the ledgers.

## 1. Strengths and differentiation (evidenced)
- **Ask before recording.** A medicine report is stored only after a spoken yes. A negation produced a question and no row on all three engines tested live. Family sees "reported, not verified"; absence is never called "missed".
- **Consent that actually empties the view.** Withdrawing sharing empties the family view at once and hides notes made while withdrawn (DB tests `consent*.test.ts`, plus browser).
- **Honest emergency behaviour.** Rule-based urgent detection (not the model), fixed guidance pointing to the 112 button, never "help is on the way", alert states sent/delivered/seen kept separate. Live on v3; v4 Flash emergency turn ran live once.
- **Honest refusals.** It refuses a feature it lacks instead of faking it.
- **Telugu/Hindi/English, code-switching** on synthetic speech.
- **Guard layer and test depth.** Recorded: 950 unit, 563 integration (real Postgres), browser suites. Tests use scripted models: they prove the pipeline, not the model.
- **Disclosure discipline:** limits are written down (`docs/final/JUDGE_QA_20.md`). Differentiation versus other teams is **not assessed**: no competitor evidence exists.

## 2. Weaknesses that could cost the competition
1. **Latency.** Human acceptance rejected conversation: median 4.0 s, p90 8.9 s, max 11.5 s; 504 `model_timeout` on Gemini stalls. Goal under 3 s median not met on live audio. Benchmark: v4 Flash first sound median 4.94 s (n=3), v3 7.02 s (n=7).
2. **No real-user or real-phone evidence.** All speech tests synthetic; no physical Pixel/iPhone run; no live-mic 5/10 min run.
3. **Short-term recall unreliable** (model behaviour; v3 right once, v4 wrong once).
4. **Hosted demo runs an old commit** (`/presenter` 404, free plan, 21 s cold start).
5. **Real SMS/calls never run** on this release; telephony is a test double.
6. **v4 Flash barge-in and native-engine emergency not cleanly verified live.**
7. **Telugu/Hindi UI wording machine-drafted**, not native-reviewed.
8. **Provider budget uncertain**; no dashboard check; no paid runs authorised.

## 3. Requirement to implementation map
Full table with evidence and gaps: `docs/final/REQUIREMENT_MATRIX.md` (R1 rows recovered from secondary sources; the Round 1 proposal is not in the repo). Summary by status as recorded there:

| Requirement | Status | Where |
|---|---|---|
| Multilingual voice | Partial (synthetic only) | `src/server/providers/sarvam.ts`, `src/server/voice/turn.ts` |
| Medicine records from data, not memory | Done | `src/server/care/`, DB care/med tests |
| Consent and withdraw | Done | `src/server/care/`, `consent*.test.ts` |
| Emergency alert and acknowledgement | Done in-app; SMS/call Partial | `src/server/care/phrases.ts`, alert tests, `src/server/alerts/` |
| Proactive check-ins | Partial (needs external cron on free hosting) | `proactive.test.ts` |
| Voice onboarding, one sentence to records | Done | voice-onboarding tests |
| AI never sets dose | Done | `med-drafts`, `care-safety` |
| One-time-code pairing | Done | `pairing-*` tests |
| Speech budget in DB | Done | `speech-budget` tests |
| No raw audio stored | Done | consent tests |
| Emergency recording | Partial (no approved recordings; browser speech fallback) | |
| Hands-free, barge-in | Partial (fake mic only) | `voice-handsfree`, `voice-continuity` |
| Hosted live link | Partial (old commit) | `render.yaml` |
| Docker one-command run | Partial (not run on the Mac) | `docker-compose.yml` |
| Android background listening, offline phrase recognition, SMS fallback | Roadmap | none |
| Pilot targets (90% tasks etc.) | Roadmap, none measured | none |
| Since the matrix: spoken app control, PWA, theme, habit-aware prompts, phone tabs | Done (unit/e2e only) | `docs/final/PRODUCT_LEDGER.md` |

## 4. Known bugs and unverified features
Bugs: `tests/e2e/voice-ui.spec.ts:98` intermittent (v6, v7); Gemini tail stalls cause 504 (12 s cap); model recall failure; `/api/proactive` returned 401 on the natural engine (forwards only the elder cookie); loudspeaker echo untested.
Unverified: live-mic long runs; any physical device; PWA install; TalkBack/VoiceOver; real SMS/call; Docker route; Render deploy of this build; native-engine emergency and barge-in; real-audio spoken navigation; hybrid onboarding on a second device; the full suites after the final merge into `integrated`.
Details: `HANDOVER.md` section 5.

## 5. Ranked remaining work (Windows)
**P0**
1. Run typecheck, lint, unit, integration, e2e on the Windows checkout; record real counts.
2. Redeploy the hosted demo from this branch; smoke `/api/health` and `/presenter`; keep the previous Render deploy as rollback.
3. Rehearse the 3-minute demo end to end with a person and mic on the final laptop and network; keep the recorded video.
4. Verify emergency and barge-in live on the primary engine with the corrected harness (needs owner-approved spend).
5. Decide the default voice (Roopa) and make it permanent.
**P1**
6. Cut the Gemini tail (timeouts) and re-measure live audio latency; consider the streaming patch only after review.
7. Native Telugu/Hindi wording review.
8. Pixel or phone run of pairing and a spoken session; PWA install check.
**Optional**
9. Approved emergency audio recordings. 10. Real SMS/call with owner approval. 11. Android wrapper (needs public HTTPS). 12. Natural engine (`voice-poc`) after safety verification.

## 6. Skills and subagents for autonomous execution
Skills: `run` (launch and drive the app), `engineering:testing-strategy`, `engineering:debug`, `engineering:deploy-checklist`, `code-review`, `security-review`, `simplify`, `design:accessibility-review`, `verify-and-stop` (`caveman:`) to prove existing work before changing it.
Subagents: `Explore` for read-only sweeps; `Plan` for the latency work; `general-purpose` for isolated test runs.
Rule: no agent makes paid provider calls without fresh owner approval.

## 7. Strongest three-minute demonstration
Source: `docs/final/DEMO_SCRIPTS.md` section B (steps observed working). Order: problem and fictional household (0:00); pairing shown 5 s; warm Telugu reply to good news; negation line, it asks, "అవును", family screen shows one "reported, not verified" record (the core differentiator); honest refusal of a reminder; consent withdrawal empties the family screen; emergency line with fixed guidance and honest alert state; close. About 5 spoken turns. Never ask the recall question. Never say "help is on the way", "calls 112", "instant", "human-like".

## 8. Hard judge questions
Twenty answered with evidence paths in `docs/final/JUDGE_QA_20.md`. Key ones: not just a wrapper (code validates, asks yes, blocks false claims); latency is slower than a human (4.94 s / 7.02 s medians, small samples); no real elderly users tested; emergency does not call 112; v4 Flash emergency and barge-in only partly verified; cost per household is not established; recall is the weakest part.

## 9. Deployment, network, demo fallback
- Primary: stable v4 Flash engine; fallback: v3 Ritu; natural engine not on stage (`docs/final/RELEASE_RUNBOOK.md`).
- Hosting: Render free plan has a 21 s cold start: warm it before the slot. Deployment steps and the exposure checklist: `docs/final/RENDER_DEPLOYMENT.md`. Rollback: previous Render deploy or branch `release/neel-haldi-ea938f1`.
- Network: phone hotspot as backup. Recognition and replies need internet; the 112 button does not.
- Fallbacks in order: say the sentence again once; switch engine; typed box; recorded video. Failure table: `docs/final/DEMO_SCRIPTS.md`.
- Keep `SPOKEN_MODEL_TIMEOUT_MS=12000` and the speech caps set.

## 10. Go / no-go criteria
**GO only if all are true:**
1. Unit, integration and e2e pass on the final commit, with counts recorded and any intermittent test named.
2. The hosted URL serves the final commit; `/api/health` ok; `/presenter` loads; no secrets or `.env` in the repo.
3. The 3-minute script runs twice in a row on the demo laptop and network with the real mic; the confirm-before-record and emergency scenes both work.
4. Provider balances checked in the dashboards and caps set; fallback engine and recorded video ready.
5. No claim in the pitch exceeds the evidence (see "Words never to say" in `DEMO_SCRIPTS.md`).
**NO-GO (use recorded video plus typed box) if:** the live emergency scene or confirm-before-record fails in rehearsal, or the hosted copy is not the final commit and cannot be redeployed.
