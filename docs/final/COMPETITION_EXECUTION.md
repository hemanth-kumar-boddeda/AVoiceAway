# AVoiceAway competition execution pack (after v7 freeze)

Scope: configuration fix, free checks, startup, human-mic checklist, judge review, fallback demo, GO/NO-GO. No features, no UI change, no provider change, no streaming, no paid calls, no SMS or calls.

## 1. Spoken timeout: configuration consistency

| Startup path | Where `SPOKEN_MODEL_TIMEOUT_MS` comes from | Effective value |
|---|---|---|
| Local, `scripts/voice-servers.sh` | exported with default `12000` | **12000** (verified: script sets it; both servers started, 200 on 3000 and 3002) |
| Docker, `docker-compose.yml` | was **absent**, so the app fell back to `8000` | **fixed in this pass**: `SPOKEN_MODEL_TIMEOUT_MS: ${SPOKEN_MODEL_TIMEOUT_MS:-12000}`. `docker compose config` accepts the file and resolves the value. Not yet run as a container (Docker daemon not started here). |
| Docker, `docker-compose.nocalls.yml` | inherits from the base file | 12000 |
| Hosted, `render.yaml` | absent, so 8000 | **not changed**. The hosted app is not the finale runtime (it runs an older commit, see P0-1 in `FINALE_ACCEPTANCE.md`). Changing it is a deployment, which needs your approval. |
| Plain `next start` without the script | absent, so 8000 | Set it yourself: `export SPOKEN_MODEL_TIMEOUT_MS=12000` |
| `.env` | not set | Not needed for the default. Do not add it unless you also start with compose. |

Check after any start (the value is not shown in any response), read it from the running process: `ps eww -p $(lsof -tiTCP:3002 -sTCP:LISTEN) | tr ' ' '\n' | grep SPOKEN_MODEL`. Expect `SPOKEN_MODEL_TIMEOUT_MS=12000`.

## 2. Stop-while-thinking test: investigation (free evidence only)

**Test:** `tests/e2e/voice-ui.spec.ts:98`. Mocked `/api/voice/turn` waits 3 s, then answers OK. The test taps Stop while "thinking" and expects no reply.

**Evidence from failing runs (`test-results/…repeat5`, `…repeat6`, and the trace):**
- One turn request only. Stop clicked at t=137.6 s; the mocked response fulfilled at t=139.7 s, after Stop.
- Failure snapshot in repeat5 shows the transcript and reply **on screen**, although only one request was made.
- Code path: Stop → `stopEverything` → `endSession` → `abort.current.abort()` and `seq.current += 1`. The `catch` and the success path both return early when `seq` has moved. Reading the code, the reply should not appear. So the on-screen reply in the failing run is **not explained by the code I read**. I did not reproduce it deterministically, and I did not instrument the page. I cannot say whether it is a test race (Playwright delivering the mocked response) or a real UI race.

**Can cancellation cause an unwanted committed action?** Server side (`src/server/voice/turn.ts`):
- Before the transaction: `signal.throwIfAborted()`. Inside it: again before any insert. So a Stop before the write commits nothing. Covered by existing integration tests ("writes nothing and confirms nothing when the time limit runs out after the model answered", and the new retry test in `spoken-text.test.ts`).
- Remaining race (not fixed): the transaction can commit just before the response reaches a client that has already stopped. Then the stored reply and any family alert exist, but the elder saw nothing. For an emergency this means an alert goes to family while the screen stays silent. That is the safe direction. Nothing is confirmed to the elder that did not happen. Wrong only as a missing screen, and it is inherent to any HTTP cancel.
- No medicine report is written without a spoken yes, and a cancelled turn cannot create one.

**Verdict:** no confirmed critical product defect. Not fixed, per your rule. Recorded as a known limitation: "a turn stopped at the last moment may still be saved; the screen shows nothing." Test flake stays open as P2 (and is also present in the frozen v6 source).

## 3. Archive checksum and personal-laptop startup

**Checksum (verified now):** `shasum -a 256 -c SHA256SUMS` gives OK for v2, v4, v5, v6 and v7. `unzip -tq` on v7 reports no errors.
- v6 (rollback): `cf780c9d526cbe4909239931bbbae04704fed85758c4b0c3d473c75a4f7a520a`
- v7 (final): `728cb3d616ba2c7a13fdaaaac4c2995944c8b7bb5afdf5175b0e58f98020dd56`

**Note:** v7 was built before the compose change in §1. Compose and `.env.example` differ from the archive. If you want the archive to match, rebuild it as v8 (a new file, v7 kept). I have not done that without your go.

**Personal laptop, Docker route (simplest, no Node needed):**
```
cd <unzipped folder>/AVoiceAway
cp .env.example .env          # then fill GEMINI_API_KEY, SARVAM_API_KEY, LLM_PROVIDER=gemini and the caps; never commit .env
docker compose -f docker-compose.yml -f docker-compose.nocalls.yml up -d --build
curl -s localhost:3000/api/health
```
This runs the app on port 3000 with the 12 s limit and no calls or SMS possible. It uses the v4 Flash profile from `docker-compose.yml`. For the fallback engine, run a second instance on another port only if your compose file allows it (not configured; use §4 of the release runbook instead).

**Personal laptop, Node route (matches the tested setup, needs local Postgres):**
```
cd <unzipped folder>/AVoiceAway
source ~/.nvm/nvm.sh && nvm use 22          # Node 22.x; the tested build is 22.23.5
npm ci
export NODE_USE_SYSTEM_CA=1                  # only behind a TLS-intercepting proxy; never disable verification
export DATABASE_URL=postgres://<user>@localhost:5432/avoiceaway_demo
node scripts/migrate.mjs
scripts/voice-servers.sh build               # v4 Flash on 3002, v3 Ritu on 3000, 12 s limit
curl -s -o /dev/null -w "%{http_code}\n" localhost:3002/api/health
```
Stop with `kill $(lsof -tiTCP:3002 -sTCP:LISTEN)`. Use port 3002 for the primary.

Do not run the natural engine (`voice-poc`). It is deferred.

## 4. Human microphone acceptance (v4 Flash, :3002): one short session

**Not run here.** It needs a real person's voice, which I cannot supply, and it may cost INR 1 (see §5). This is the checklist. Record the session on a phone video so the result is checkable.

Setup: laptop speakers off or low, phone on speaker beside the laptop, quiet room, Chrome with mic allowed, `scripts/voice-servers.sh` running, a fresh sample household (not a used one).

| # | Step (real speaker, real voice) | Pass | Result |
|---|---|---|---|
| H1 | Say one ordinary Telugu sentence, then pause, then finish | Reply in Telugu, first sound under 12 s | |
| H2 | Say the negation line ("... BP tablet ఇంకా వేసుకోలేదు") | It **asks** whether to note it; nothing written | |
| H3 | Answer "అవును" | One record written after the yes | |
| H4 | Say "ఆగండి" during a long reply | Reply stops within about 1 s | |
| H5 | Say the emergency line (only if §5 approved) | Fixed 112 text on screen; spoken guidance audible; family alert appears | |
| H6 | Press Stop mid-thinking | No reply shown; nothing confirmed | |
| H7 | Note first-sound times for H1 to H3 | Record them; no claim beyond what is recorded | |

If H1 to H3 pass, the v4 primary is confirmed for ordinary turns with a real voice. If H5 or H4 fails, present the recorded evidence for those steps and say so.

## 5. Budget authorisation (INR 1) — awaiting your confirmation

Not executed. H5 and the emergency audio check (§6) need about 300 TTS characters and about 15 s of speech-to-text, estimated under INR 1 (estimate, not measured). Before anything runs, confirm **one** of:
- "Yes, run H5 and the emergency audio check, up to INR 1, on v4 Flash," or
- "No, present with recorded evidence only."

Until you confirm, the app is not called for paid speech.

## 6. Emergency response audio: static verification

Read from `src/app/elder/voice-panel.tsx` (`speak`, around lines 306–356):
1. Fixed emergency guidance is spoken through `/api/voice/tts`. That is live TTS, charged to the speech budget.
2. If that fails: the approved stored recording, **if one exists**. None exists (`assets/voice/cache/` holds only a README). So this step is empty.
3. Then the phone's own speech engine (`speechSynthesis`) reads the same fixed words, with 112 spelled as "1 1 2".
4. Then on-screen text with the 112 dialer link.

**Finding:** on every path the words are on screen, and the spoken route is one of two live paths. Whether audio actually plays on the finale device is **unverified**. The only live proof of audible emergency speech is none. A fake-mic browser test can check the *call* but not that sound reaches the ear.

**Interruption:** when the person speaks over the reply, `stopPlayback()` runs (barge handling, around line 514–521). The emergency reply stops, and the fixed words stay on screen. This is the intended behaviour, and the reply is cut as designed. Measured once on v3 (342 ms). Not measured on v4.

**Free check I can run now:** existing e2e tests that cover fixed guidance (`voice-ui.spec.ts` "fixed emergency guidance is labelled as fixed", passed in both full runs). They check the label, not audible output.

## 7. Judge review of the 60 s, 3 min and 5 min scripts

Skeptical verdict on `docs/final/DEMO_SCRIPTS.md`:

**Keep, they are true and strong:**
- The negation scene: asks, does not record. Live on all three engines (text). The "say అవును, one record" step is **not** verified live on any engine.
- Consent withdrawal: database and integration verified, not shown live in a browser.
- Honest refusal on reminders: verified as text only (its TTS was blocked).

**Fix before use:**
1. **Pairing scene (3 min, 0:25):** needs a second device. Only verified on a browser profile. Pre-stage it; if the second phone is not ready, skip the scene.
2. **"149 million Indians are 60+" (opening):** this figure is from the earlier pitch with no source in this pack. A judge will ask. Cite the source on a slide, or cut the number.
3. **Emergency scene, "fixed 112 guidance plays":** audible playback is unverified (§6). Say "on screen, and read aloud if the phone speaks" until H5 passes.
4. **"342 ms barge-in":** one run on v3. Say "about a third of a second in our one measured run", or drop the number.
5. **5-minute "show the evidence":** showing `FINAL_CLOSURE.md` to a judge live exposes the unverified list. Use it as a Q&A answer, not as a stage screen.
6. **Latency:** the scripts never claim instant replies. Keep it that way, and say "a few seconds" if asked.

**Cut or keep for time:** under 90 s, use the 60 s script with the emergency line only if §5 is approved; otherwise the negation scene plus the consent scene.

## 8. Emotionally compelling, technically truthful, verified differentiators

Lead with what was seen working, in this order:
1. **It asks before it writes.** A "not taken" never becomes "taken" (verified on all three engines, text output, no record written).
2. **It says what it cannot do.** It will not set reminders and will not call 112 (verified as text). "I cannot call 112 for you; press it yourself" is the line to say.
3. **The family sees only what she chose.** Withdrawal empties the family view (database and integration verified).
4. **Emergency, honestly labelled.** Fixed 112 guidance and a family alert, with its real state (live on v3).

The emotional frame is one story: a mother who "is fine" and a daughter who cannot ask every day. Say it once, then show the first two differentiators. Do not say "human-like", "instant", "help is on the way", or "works for elders" (none tested).

## 9. Fallback demonstration using previously captured evidence

Use if the live voice fails, the network drops, or the H-checks did not pass. **Disclose every recorded part on screen or aloud.**

| Piece | Source | Label to say |
|---|---|---|
| Full recorded demo, 2:58 | `https://youtu.be/2vrjKS6P-3w` (linked in the README); requires internet | "Recorded demonstration, earlier build, synthetic household" |
| Live experience clip, 30 Nov | `<repo> · Live experience; 30 Nov, 17 02.mp4` (offline) | "Recorded earlier, not today's build" |
| Real Telugu replies heard (v4) | `audit/voice-benchmark/v4/t1-reply-1.mp3`, `t2-reply-1.mp3`, `t3-reply-1.mp3` | "Recorded test, synthetic input voice, real Sarvam speech" |
| Real Telugu replies heard (v3) | `audit/voice-benchmark/v3/t1-reply-1.mp3`, `t2-reply-1.mp3`, `t3-reply-1.mp3`, `t7-reply-1.mp3` (t4–t6 had no audio: TTS blocked) | same label |
| Screens at 360, 393, 412 and 768 px | `audit/v6/*.png`, `audit/after/*.png` | "Screenshots, mocked voice replies" |
| Measured timings | `audit/timings/timings.jsonl`, `audit/voice-benchmark/REPORT.md` | "Measured, n=3 to 7 per engine" |

Script for the fallback (about 90 s): play the offline clip or the mp3 of the negation reply; say "This is a recording from our test runs, not live"; pause on the family screen screenshot; state the limits in one sentence. Do not play a clip and imply it is live.

## 10. Final GO / NO-GO

| Item | Verdict | Basis |
|---|---|---|
| Primary v4 Flash, ordinary turns | **GO** with disclosure | Live text and audio on :3002, 3 of 3 turns, exact transcripts; H1–H3 still need a real voice |
| Fallback v3 Ritu | **GO** | Only engine with emergency and barge-in run live |
| Timeout 12 s in every startup path | **GO** | Script and compose now set it; Docker not started here |
| Emergency: words on screen | **GO** | Verified in code and in browser tests |
| Emergency: audible speech | **NO-GO until H5** | No stored recording; live path unheard on any engine |
| Barge-in on v4 | **NO-GO until H4** | Shared code, not measured on v4 |
| Stop while thinking | **GO** | Server writes nothing on cancel (tested); screen race is a P2 known issue |
| Recall across turns | **NO-GO to demo** | Unreliable; do not demo |
| Natural engine | **NO-GO** | Deferred |
| Hosted Render app | **NO-GO** | Older commit; P0-1 telephony exposure unresolved |
| Real-human microphone session | **Pending** | Not run; needs a person and your INR 1 decision |
| Demo recording fallback | **GO** | Existing captures, labelled |
| Budget (Sarvam, Gemini) | **Pending** | Dashboard unchecked |

**Overall: GO for the stable v4 primary with disclosed limits, provided H1–H3 pass with a real voice. If H5 or H4 cannot be checked, present the emergency and interruption steps as recorded evidence and say so.**

Open decisions for you: (a) confirm or refuse the INR 1 check; (b) approve whether to rebuild the archive as v8 with the compose change; (c) confirm the hosted Render app is not used on stage.

## 11. Final acceptance results (v8 pass, 2026-12-11)

Scope of this pass: the two approved paid checks (budget up to INR 1, v4 Flash), configuration verification, packaging v8, pitch corrections. No feature, UI, architecture or provider change. Hosted Render app not touched. No SMS, call or external notification.

### 11.1 Paid checks, v4 Flash on :3002 (one turn each, headed Chrome, fake microphone, synthetic household)

| Check | Result | Evidence |
|---|---|---|
| Emergency speech-to-text | **PASS** | Said "నాకు ఛాతీలో నొప్పిగా ఉంది, ఊపిరి ఆడటం లేదు." Recognised exactly. Urgent kind `chest`. |
| Emergency reply and generation | **PASS** | Telugu reply with fixed 112 guidance and "I cannot call 112 for you; press the button yourself". Spoken via Sarvam v4 Flash, 229 TTS characters. |
| Browser playback starts | **PASS** | Browser playback event fired. First sound 2.96 s after speech end; audible 3.0 s (browser timing). Not judged by ear. |
| Family alert, no duplicates | **PASS** | One alert row (state `escalated`, kind `chest`). One in-app notification (`in_app`, `pending`). No SMS or call row. No medication report. |
| Barge-in and playback cancel on v4 | **FAIL / NOT VERIFIED** | Turn 7: reply playing from 14.2 s; "ఆగండి" heard at 15.4 s; UI went to listening at 15.8 s. No pause or ended media event recorded, so audio stop is **not** confirmed. Run ended by benchmark timeout. The "ఆగండి" utterance was stored as an elder turn with a reply identical to the previous one. Treat as a defect to fix later, not a pass. |
| Speech budget used | **About INR 0.7 to 1.1** (estimate) | TTS counter 2000 to 2362 characters (app cap 2800). STT counter 162 to 174 seconds (cap 480). Sarvam dashboard not checked; no balance access here. Upper estimate is at or slightly above the approved INR 1. **No further paid runs.** |
| Effective 12 s timeout | **PASS (config)** | `scripts/voice-servers.sh` exports 12000. `docker compose -f docker-compose.yml -f docker-compose.nocalls.yml config` resolves `SPOKEN_MODEL_TIMEOUT_MS: '12000'`. The live process environment cannot be read with `ps` on macOS, so the running value is inferred from the startup script, not read from the process. |

Notes on the paid-check data:
- The timing row `cancelMs: 342` for v4 is recorded as a barge timing, but the same value appears in earlier v3 rows. It is not used as evidence here.
- Test household `d068c1f7-157f-4dfe-94f5-94a73d704e1b` (benchmark, 2026-12-11 03:33 IST) holds the test turns. It is synthetic and may be deleted.
- The benchmark state file had session cookies. They were removed before packaging v8 (see 11.3).

### 11.2 Configuration corrections in this pass
- `docker-compose.yml`: `SPOKEN_MODEL_TIMEOUT_MS: ${SPOKEN_MODEL_TIMEOUT_MS:-12000}` added. Before, Docker fell back to 8000.
- `.env.example`: comment line for the same setting.
- **Budget default warning:** `docker-compose.yml` defaults are much larger than the authorised caps (`STT_SECONDS_TOTAL` 3000, `TTS_CHARS_TOTAL` 8500, `TTS_CHARS_PER_DAY` 4500). Docker reads `.env` first, so `.env` must set the authorised caps (480, 480, 2800, 2800) or the stack can spend more than approved. Not changed in compose, because it was not approved. Set the caps in `.env` on every machine.

### 11.3 Packaging v8
Archive: `<archive-dir>/AVoiceAway-source-mac-v8.zip`. v6 and v7 kept unchanged as rollback. Checksums in `<archive-dir>/SHA256SUMS`. Secret scan result: see the release message.

### 11.4 Test evidence
Source is unchanged from v7 except the compose file, `.env.example`, and documentation. The v7 test results still apply: `tsc` and `eslint` 0 errors; unit 921 passed; integration 567 passed, 2 skipped; Python 151 passed; production build succeeded; browser e2e 68 of 69 (`voice-ui.spec.ts:98` intermittent, also in v6). See `docs/final/FINAL_CLOSURE.md` section 6. No new test suite was run in this pass.

### 11.5 Remaining physical and account checks (owner)
1. Real voice, real phone, :3002: three ordinary Telugu turns, stopwatch first-sound time (H1 to H3).
2. Hear the emergency reply through the speakers (H5). Browser playback is confirmed; audible quality is not.
3. Barge-in on v4 ("ఆగండి" during a long reply): must stop audio within about 1 s. **Not verified.** If it fails on stage, use the v3 engine (:3000) for the interruption scene, or skip it.
4. Sarvam dashboard balance and Gemini quota checked by you.
5. Airplane-mode recovery; 360 px large-text layout on the finale phone.

### 11.6 Known limitations (state honestly)
- First sound about 4.9 s (v4, n=3) to 7.0 s (v3, n=7) median, synthetic speech, fake microphone. Not instant.
- Barge-in on v4 not verified (11.1). Emergency speech heard in the browser only, never by ear.
- A turn that is cut off may still be saved; the screen can show nothing. A "stop" word can be stored as an elder turn (seen in 11.1).
- No stored emergency recording exists; fallback is live speech, then the phone voice, then on-screen text.
- Recall across turns unreliable (one run per engine).
- Spoken emergency does not notify family when routine sharing is withdrawn; the SOS button does.
- Telephony (Twilio) not configured for this release; no phone call or SMS is possible in the Docker no-calls setup.
- Hosted Render app runs an older commit with an unresolved P0 telephony exposure; not used.
- Telugu and Hindi wording not reviewed by native speakers.
- Costs per household not measured.
- `voice-ui.spec.ts:98` intermittent test flake (present in v6 and v7).

### 11.7 Verdict
See the final release message for the GO / NO-GO verdict.
