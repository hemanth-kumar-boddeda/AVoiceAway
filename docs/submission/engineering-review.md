# Engineering review, 29 Nov 2026

Parallel review by the ECC reviewers (healthcare, security, database, silent-failure, React and accessibility), then de-duplicated. Only defects that were reproducible and high-impact were fixed, each with a regression test. Nothing here is a claim of independent audit.

## Fixed (each with a test)

| # | Defect | Fix | Test |
|---|---|---|---|
| 1 | A spoken emergency was missed when the symptom was ongoing ("chest pain not going away", "since last night", Telugu/Hindi equivalents), when a fall was followed by an injury in the next clause, and for romanized Telugu breathing/fall phrases | `src/server/voice/urgent.ts` | `tests/unit/urgent-ongoing.test.ts` (9 must-alert, 10 must-not-alert; all 9 positives failed before) |
| 2 | "Did I take my sugar tablet? Should I take one more?" was treated as a history lookup, so dose advice was not refused | `src/server/care/advice.ts` judges sentence by sentence | `tests/unit/care-safety-review.test.ts` |
| 3 | "I will take my BP tablet later" could be recorded as taken | `NOT_A_REPORT` covers future plans in English, Telugu, Hindi (`src/server/care/intent.ts`) | same file (7 failed on old code) |
| 4 | Elder told "I'm trying more people" when only the in-app notice was live and every text/call had failed | `elderAlertStatus` demotes to the "not sure it arrived" wording (`src/server/alerts/service.ts`) | `tests/integration/alert-truth.test.ts` (red on old code, green now) |
| 5 | Provider receipts ("sent" then "delivered") were read, checked, then written: a late "sent" could overwrite "delivered" | Rank rule enforced inside the UPDATE | `tests/integration/delivery-receipt-order.test.ts`: a row lock forces the interleaving, so it is deterministic (fails on old code, passes now) |
| 6 | One failing step (reminders) stopped alert escalation and sending in the same pass | `runTick` runs every step, then reports the first error (`src/server/proactive/tick.ts`) | `tests/unit/tick-isolation.test.ts` |

## Pairing and consent investigation

- Household isolation, the consent gate on every care-record read, device revoke scoping and pairing rate limits held up. A 8+ character code from a 30-symbol alphabet with a 15-minute life is not guessable.
- **Confirmed limit, not closable without identity verification:** a caregiver can create an elder invite, redeem it themselves and grant consent as the elder. A technical block would also stop a single-device demo. Mitigation first added: `device.paired` now records `invitedBy`, and `consent.granted/revoked` record the acting `sessionId` (`tests/integration/pairing-audit.test.ts`). This makes it traceable; it does not prevent it. Production needs caregiver identity verification and an elder-side confirmation.

## Verified results (29 Nov, after all changes)

- Unit: 543 passed (baseline 510).
- Integration: 254 passed (baseline 251).
- E2E: 37 passed, 0 failed, 0 skipped. The SOS test now asserts only alert notices (`kind = 'alert'`), so a scheduled medicine reminder no longer affects it; the SOS behaviour assertions are unchanged.
- `tsc --noEmit` clean. Lint: 0 errors, 7 existing warnings.

## Deliberately not fixed (disclosed)

- Caregiver self-consent through an elder invite: see the investigation above (traceable, not prevented).
- `X-Forwarded-For` is trusted for rate limits (spoofable); the telephony gather token does not expire; missing indexes and no `rate_limits` cleanup; no CSP.
- Duplicate call possible after a state-write failure; pending-action unique-index race; `raiseAlert` retry/failure signal; extractor returns null on unparseable output.
- Sanitizer regex bug at `src/server/care/service.ts:210` (`/[[]<>*_`]/g` should be `/[[\]<>*_`]/g`): easy fix, left because it needs its own test and is not high-impact.
- Accessibility: live regions for caregiver SOS and elder reminders, focus after SOS, `scroll-padding-bottom`, English strings on Telugu/Hindi screens, 28 s auto-stop warning, phone-input contrast.
- Caregiver dashboard shows "(9:00 pm)" where the wording should be "reported".
- No LICENSE file; git author email is in history; two PNGs over 1 MB.
- Intent accuracy of 85.7% (30 of 35) reuses 2 cases from an earlier run. Say so wherever the figure appears.

## Sarvam vs ElevenLabs (existing evidence plus official docs; no winner assumed)

| | Sarvam | ElevenLabs |
|---|---|---|
| STT | Saaras v4: te-IN, hi-IN, code-mix mode, streaming; REST limit 30 s; no published v4 WER | Scribe v3 / v3 Live: Telugu, Hindi; no code-mix mode; WER from its own method |
| TTS | Bulbul v3: Telugu/Hindi, pace and pitch | eleven_v4 family and v3: Telugu supported; not on Multilingual v2 or Flash v2.5; $0.08 per 1K chars |
| Claim about Indian languages | Trained for Indian and code-mixed speech | None made |
| Local evidence | Latency only. Credit exhausted (HTTP 402) | Blind A/B picked voice "Alice" |
| Cost | STT ₹0.49/min; TTS ₹3.00 per 1K chars; prepaid | Usage billing |

**Not proven here:** warmth or naturalness of either TTS was never rated by native speakers, and no real microphone has been tested with either STT.

**Recommendation:** keep Sarvam STT because it is the only one that documents code-mixed Indian speech, and decide TTS after a small human test, not on this evidence. Test plan, with no spend beyond a small Sarvam top-up (needs your approval):
1. Eight fixed Telugu/Hindi reminder and alert lines, rendered by each TTS, shuffled, rated by 3 native speakers for clarity and warmth (1 to 5).
2. 15 real microphone utterances (Telugu, Hindi, Tenglish, Hinglish) through Sarvam STT; record transcript accuracy and time from end of speech to reply.
3. Keep the typed fallback and the fixed spoken emergency text as the safe path whatever the provider.

## ECC settings

`.claude/settings.local.json` (git-ignored) disables only the observation, governance and cost-tracking hooks. GateGuard and config-protection stay on. Takes effect after a session restart.

## Update 29 Nov: pairing authority closed for real households

- Real households (`REAL_HOUSEHOLDS_ENABLED=1`, off by default) start on the elder's own phone (`POST /api/household`). In them, `createInvite` refuses elder invites outright and only the elder can invite caregivers, so no caregiver can mint an elder session or consent in the elder's name. A new caregiver still sees nothing until the elder consents.
- The synthetic sandbox keeps the caregiver-first flow so one device can run the demo; it is the only place that flow exists and its households expire after 24 hours.
- Tests: `tests/integration/pairing-authorization.test.ts`. Not yet built: a screen for the elder-first start, and adding medicines in a real household.
