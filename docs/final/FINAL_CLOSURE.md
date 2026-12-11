# AVoiceAway final closure report (2026-12-11, development frozen after this)

Decision recorded: **primary = stable v4 Flash (:3002), fallback = stable v3 Ritu (:3000), natural engine deferred until after the hackathon.** No paid request, call, SMS or deployment was made for this report. All analysis uses recordings already in `audit/voice-benchmark/`, `audit/timings/` and the code.

## 1. Pronoun recall ("Granddaughter is coming tomorrow." then "When is she coming?")

**Verdict: model behaviour. No routing or context defect. No code changed.**

What was checked (free, deterministic):
- **Routing.** `myDayAsk` (`src/server/care/my-day-speech.ts`) matches only "who is coming / anyone visiting" style questions. "When is she coming?" and the Telugu "ఎప్పుడు వస్తుంది?" match nothing, so no fixed sentence intercepts them. The turn goes to the model.
- **Context construction.** A scratch integration probe (run, then deleted) played "My granddaughter is coming tomorrow, I am happy." → "I have not taken my BP tablet yet." → "When is she coming?" with a recording provider. The third model call received all earlier turns in order, including "coming tomorrow", plus the new question. `tests/integration/short-term-memory.test.ts` already pins this (history reaches the model, is per-person, is not saved as long-term memory). Window: 12 turns, 3 hours (`turn.ts` `loadHistory`).
- **Recorded evidence.** Stored database rows in `v4/t3.json` show the first turn ("granddaughter comes tomorrow") was in the household history 4 minutes earlier. v4 heard the whole sentence **with the noun**: "మనవరాలు ఎప్పుడు వస్తుంది?" and still answered "I do not know what time she comes". So pronoun resolution is not the cause; the model read "when" as *time of day* and ignored "tomorrow".
- **Possible contributing cause, not confirmed:** the system prompt line "never say anyone has been called, told or is coming" (`prompt.ts`, family-safety rule) may make the model over-cautious about stating that someone is coming. I cannot confirm that without a paid model run, and an unverified prompt edit could change safety wording that passed 107 scripted scenarios. Deferred; do not edit before the finale.

**Correction to the earlier benchmark report.** `REPORT.md` and `TRANSCRIPTS.md` say recall "failed on all three engines". The raw `v3/t3.json` shows otherwise: on v3 the pause split the sentence into two turns ("మనవరాలు." and "ఎప్పుడు వస్తుంది?"). The *first* fragment got an unrelated tablet reply; the *final* question got **"అవునండి, రేపు మనవరాలు వస్తోంది కదా"** ("yes, the granddaughter is coming tomorrow", correct) and that is the audio that played (53 TTS characters, matches). The transcript table picked the wrong reply. Corrected status: **v3 recalled correctly once (n=1, helped by the fragment repeating the noun); v4 failed once (n=1); natural failed once (n=1).** Never claim recall is reliable. It is unverified at n=1 per engine.

Stage rule: do not rely on the recall question. If asked live, ask it as "Who is coming tomorrow?", which still reaches the model with history but has no stored plan; it is **untested live**.

## 2. SPOKEN_MODEL_TIMEOUT_MS = 12000

What the setting is (`src/app/api/voice/turn/route.ts:49`): one `AbortSignal.timeout` for a whole spoken turn (speech-to-text plus every model call). Default 8000. Typed, non-spoken turns have no limit.

Evidence (21 recorded stable turns with server time, `audit/timings/timings.jsonl`):
| Cap | Turns that would exceed it | Share |
|---|---|---|
| 8 s | 9.2, 9.7, 10.5, 14.4 s | 4 of 21 (19%), plus 2 earlier real timeouts at 8 s |
| 12 s | 14.4 s | 1 of 21 (5%) |
Gemini ranged 1.1 to 13.9 s per turn that day (one call alone 9.06 s). n is small and is one provider-day.

Honest effect: **12 s does not make anything faster.** It turns some failures into slow successes (up to 12 s of silence before the orb answers) and still fails the slowest ones. Failing is still better than silence forever, so a cap stays. `scripts/voice-servers.sh` now exports `SPOKEN_MODEL_TIMEOUT_MS` defaulting to 12000 (not in `docker-compose.yml`; a Docker run uses 8000 unless you add it).

Safety (deterministic, all passing): a cut turn writes nothing (`turn.ts` `signal?.throwIfAborted()` before and inside the transaction; test "writes nothing and confirms nothing when the time limit runs out after the model answered"); a stalled model gives up within the limit (existing route test); **new test** `spoken-text.test.ts` "a turn cut by the time limit can be retried with the same key": the cut turn stores no reply, the retry with the same key stores exactly one, a repeat stores no second, and an emergency does not call the model. The client turn fetch has no timer shorter than the server cap (the 10 s timer in `voice-panel.tsx` is only for audio start, after the reply exists), so 12 s is not silently cut by the browser.

Known limit (not fixed): the cap also covers speech-to-text. If speech-to-text itself stalls past the cap, a spoken emergency in that turn is lost and the screen shows the failure; the red Call 112 button is the safeguard. Text emergencies and the SOS button are not affected.

## 3. Does v4 Flash share the verified v3 emergency and interruption code?

| Item | v3 (:3000) | v4 (:3002) | Shared code coverage | Live acceptance |
|---|---|---|---|---|
| Build | same `.next` | same `.next` | yes, identical | n/a |
| Urgent detection and fixed 112 text (`urgent.ts`, `turn.ts`) | | | yes, same module | **v3 only** (1 alert row, 1 notification, fixed reply); v4 not run |
| Family alert creation | | | yes | v3 only |
| Barge-in / cut (`vad.ts`, `mic-session.ts`, `voice-panel.tsx`) | | | yes, browser code identical | **v3 only**: cut 342 ms. v4 not run |
| Emergency audio | live TTS, Ritu v3 | live TTS, Kavitha v4-flash | text shared, **voice differs** | **neither engine's emergency audio was ever heard**: TTS was budget-blocked in the benchmark. No approved stored recording exists (`assets/voice/cache/` has only a README) |
| Different part | TTS profile only (`SARVAM_TTS_PROFILES`) | | | |

So v4's emergency and interruption logic is *shared code*, covered by 217 urgent unit tests and the integration suites, and proven live on v3. It is **not accepted live on v4**, and the v4-flash voice speaking the fixed emergency sentence is unheard on any engine. Required before relying on it: one real emergency utterance and one barge-in on :3002, estimated at under 300 TTS characters and about 15 s of speech-to-text, about INR 1 (my estimate, not measured; needs your approval).

## 4. Outstanding P0 / P1 review

| # | Item | Class | Status now | Action |
|---|---|---|---|---|
| 1 | Hosted `a70939e` app lets a public visitor's household ring the authorised number if `TELEPHONY_ALLOW_SYNTHETIC` is set on Render | P0 | **Not touched.** Local runs have no Twilio config, so no call is possible. | Do not demo the hosted app live. If it must be used, unset `TELEPHONY_ALLOW_SYNTHETIC` on Render first (your decision, not mine). |
| 2 | Physical phone acceptance (mic permission, echo, TalkBack, large text) | P0 | **Open.** Only a Chromium fake mic and synthetic speech tested. | You: one real-voice, real-phone pass on the finale device. |
| 3 | Deck says fixed emergency guidance has a stored recording | P0 (honesty) | **Open.** No approved recording exists. Fallback is live TTS, then the phone's own voice, then on-screen text with the 112 link. | Say it truthfully if asked (Q&A 11). Do not edit the submitted deck. |
| 4 | Credit exhaustion | P0 | **Open.** Sarvam estimate near the limit, dashboard unchecked; local caps 480 s STT and 2,800 TTS characters in the demo database. | You: check the Sarvam dashboard. |
| 5 | Venue network | P0 | Mitigation only (runbook §7). | Tether, recorded video, typed box. |
| 6 | Spoken emergency without routine consent does not notify family | P1 | By design and documented. SOS button does notify. | State it if asked. |
| 7 | Alert receipts outside the consent filter | P1 | Known, unchanged. | Disclosed. |
| 8 | Real-voice accuracy and latency | P1 | Synthetic voice only. | Disclosed. |
| 9 | Telugu and Hindi wording never native-reviewed | P1 | Open. | Disclosed. |
| 10 | SMS unreliable on Twilio trial, Telugu call voice never confirmed by ear | P1 | Open. | Disclosed; no calls in demo. |
| 11 | Pause inside a sentence splits the turn on v3 (extra reply to a fragment) | P1 | **New finding**, seen live on v3 (and natural). v4 did not split in its one pause run. | Do not pause mid-sentence on stage. Defer (needs endpointing change). |
| 12 | Contextual recall unreliable | P1 | Section 1. | Do not demo. |
| 13 | Natural engine: emergency and barge-in unverified, proactive 401 | P1 | Deferred by decision. | Not on stage. |

Deferred, not blocking: P2 items (re-consent policy, build-tool upgrades, Hindi one-word yes). Any P0 above that is "open" cannot be closed by code and is a physical or account check for you.

## 5. Free analysis from existing recordings (summary)
- Reply audio (ffmpeg, already run): no clipping, no internal pauses over 0.35 s, v3 leading silence 0.42 s on two clips, v4 none.
- Per-turn timing (n=21 stable turns): median server time about 2.3 s on fast days; model time dominates (up to 13.9 s); stage overhead beyond the model about 2.6 to 3.1 s per turn (endpoint wait 1.6 s plus upload/STT/TTS).
- Recall: see section 1 (corrects the benchmark transcript).
- Not computable for free: naturalness, Telugu pronunciation, real elder speech accuracy.

## 6. Regression results (this tree = v7, Node 22.23.5, real Postgres, mocked providers; logs in `audit/v7-logs/`)
| Suite | Result |
|---|---|
| `tsc --noEmit`, `eslint .` | 0 errors |
| Unit | **921 passed** (56 files) |
| Integration | **567 passed, 2 skipped** (49 files; 1 new test in `spoken-text.test.ts`) |
| Natural-engine Python | 151 passed; Pipecat bridge integration 2 passed |
| Production build | succeeded |
| Browser e2e, full run 1 | 68 of 69 passed; `voice-handsfree.spec.ts:71` failed while the Python and integration suites ran at the same time; passed on isolated reruns (5 of 5) |
| Browser e2e, full run 2 (nothing else running) | 68 of 69 passed; `voice-ui.spec.ts:98` ("Stop while thinking...") failed |
**The `voice-ui.spec.ts:98` failure is intermittent and pre-existing.** Same test file, repeated 8 times against a build of the **frozen v6 source**: 1 of 8 failed; against v7: 2 of 8 failed (both samples too small to separate). Mocked route, looping fake microphone; the post-v6 browser change is only timing fields. It passed 69 of 69 once in v6. It is **not** a v7 regression, and whether it is a test race or a real "reply shows after Stop" race is **undetermined**; deferred as P2 (do not demo "Stop while thinking" right after a very short utterance; if it happens, tap Stop again or reload). `handsfree:71` is a timing assertion (bars settle) that is sensitive to machine load.

## 7. Skeptical final judge verdict

**Verified (evidence on disk):** the care pipeline "model proposes, code disposes": a medicine report is stored only after a spoken yes, negations are never stored as taken, false claims ("I called your son") are removed, diagnosis and dose advice are replaced by a fixed sentence (107 scripted scenarios, unit, integration). Consent windows on every family view. Fixed 112 guidance without the model and a family alert with honest delivery state (live on v3, synthetic voice). Barge-in cut in 342 ms (v3, one run). Idempotent retry, cut-turn writes nothing. 921 unit, 567 integration, 151 Python, build and lint clean. Real Sarvam speech-to-text exact on two synthetic Telugu/English utterances; real Gemini replies warm and in the right language.

**Not verified (do not claim):** real elderly speech or accents; a real phone's microphone and speaker; v4 Flash emergency and barge-in; any emergency audio being heard; naturalness; recall across turns; the family seeing a real SMS or call; Telugu call voice; sustained use; any user or clinical outcome; cost per household; the hosted app's current state.

**Score (skeptical, capped by unverified live voice): about 6.2 / 10.** Responsiveness is the cap: 4.5 to 7 s from end of speech to first sound on a good day, with Gemini spikes to 14 s, is not voice-first by a 1-2 s standard. The strongest differentiator is trust: it asks before it records, it refuses honestly ("I cannot set reminders", "I cannot call 112"), and the family only sees what the elder consented to. The biggest way to lose: a long silence or a failed turn in the first minute. The best way to win: show the guard layer, not the model.

**Freeze.** Source is frozen at the v7 archive. Anything further is rehearsal, presentation and the physical checks in the runbook.
