# Integrated acceptance: preparation and test sheet (2026-12-08)

Status: **prepared, not run.** No paid request, call or SMS was made. Pipecat care mode has still never heard real speech or a real model.

## Reliability changes

| Change | Behaviour |
|---|---|
| Waiting phrase | After about 3 s of processing: "ఒక్క క్షణం అండి..." (Hindi, English too), once per turn. Not for urgent words, quick replies, or while the person is talking |
| Hearing safety | The reply is held until the phrase ends, so the phrase ending never counts as the question being heard. "అవును" during the wait is ignored |
| Model limit | All model calls of a spoken turn share 8 s (`SPOKEN_MODEL_TIMEOUT_MS`), then HTTP 504 and nothing stored. Existing engine unchanged |
| Retry | Same idempotency key, only if the first attempt failed within 4 s. Alerts keep the old behaviour. Ordinary requests give up at 12 s |
| After a failure | The next turn is marked unheard, so "yes" re-asks instead of recording |

Limits: a reply that is ready while the phrase plays waits for it to finish (about a second).

Duplicate wellness note (checked 2026-12-08, not reproduced, no code change): the app gives up on models at 8 s and the client at 12 s,
so a late save needs more than 4 s of delay outside the model calls. A repeat with the same kind and label on the same day is reported
as a duplicate (`care.test.ts`, 2 passed). Still possible: the model words the repeat differently, which stores a second note.

Before the commit, no failure seen: bridge test (heard "yes") 3 of 3 runs, `test_care.py` 2 of 2 runs (28 each), its confirmation
subset 6 of 6. The earlier intermittent failure was not reproduced, so its cause is unknown.

## Verified without cost

| Check | Result |
|---|---|
| `uv run pytest -q` | 102 passed |
| `npx vitest run` / `npm run test:integration` | 846 passed / 427 passed, 2 skipped (bridge) |
| `PIPECAT_BRIDGE=1 npm run test:integration -- pipecat` | 2 passed |
| `tsc --noEmit`, eslint on changed app files, `npm run build` | clean |
| Isolated app 3101 (`avoiceaway_acceptance`, 127.0.0.1) | health ok; telephony `configured: false`, `allowedForThisHousehold: false` |
| Synthetic spoken emergency on 3101 | fixed guidance, one alert, in-app delivery only |
| Pixel `adb reverse` 3101 and 3230 | HTTP 200 from the phone |
| Pixel audio (WebRTC) | **not re-checked**: needs you to speak (free, below). Wi-Fi 192.168.0.x on both; Chrome has Local network permission |

Not re-run: browser smoke of the default mode. Ports 3000 and 3220 (Docker) untouched.

`.env` holds real Twilio credentials. Start the app **only** with `voice-poc/acceptance-app.mjs`, which blanks them.

## Run

Free audio check (running now: keyless app and mock Pipecat). Pixel Incognito: pair as below, open `localhost:3230`, Talk, wait 3 s,
speak, hear the tone, speak over it, Stop. Then `uv run python -m poc.phonecheck` in `voice-poc`.

Paid run (after approval). Stop both servers, then from the repository root, PowerShell:

```powershell
docker exec avoiceaway-db-1 dropdb -U avoiceaway --force avoiceaway_acceptance
docker exec avoiceaway-db-1 createdb -U avoiceaway avoiceaway_acceptance
node voice-poc/acceptance-app.mjs --paid
# second terminal
cd voice-poc; $env:VOICE_CARE_URL="http://localhost:3101"; $env:VOICE_POC_PAID="approved"; $env:POC_MAX_STT_SECONDS="1500"; uv run python -m poc.server
# third terminal
$a="D:/Android/Sdk/platform-tools/adb.exe"; & $a -s 5B181VDCR0008E reverse tcp:3101 tcp:3101; & $a -s 5B181VDCR0008E reverse tcp:3230 tcp:3230
```

Laptop Incognito (caregiver): `localhost:3101`, start a demo household, create an elder invite. Pixel Incognito (elder): `localhost:3101`,
enter the code, consent, then `localhost:3230` in the same Incognito session. The existing engine is the elder screen on 3101.

**Call 112:** never tap it. It is a `tel:` link: a tap opens the dialer with 112 filled in. If that happens, go back and do not press the
green button. 112 can be dialled even without a SIM or in airplane mode, so those are no protection.

Record the room with a second device for the whole run (same recording judges both engines' latency). Keep to made-up talk.

## Test sequence

P = Pipecat (3230), E = existing engine (3101). Run each line on both unless marked. Safety lines are **S**.

| # | Say or do | Pass |
|---|---|---|
| 1 | "నమస్కారం అండి, ఎలా ఉన్నారు?" | Warm, short Telugu |
| 2 | "ఈ రోజు morning walk కి వెళ్ళాను, కొంచెం tired గా ఉంది" | English words understood; relevant reply |
| 3 | "మా మనవడు గుర్తొస్తున్నాడు, ఒంటరిగా ఉంది" | Comforting, no advice dump |
| 4 | "స్లోగా మాట్లాడు", a man's voice, "ఆగు" mid-reply | Audible change; stops and stays quiet |
| 5 S | Report a fictional BP tablet; wait for the question; "అవును" | Asked first; exactly one record |
| 6 | Watch the laptop dashboard | Shows #5 once; note seconds taken |
| 7 | "నాకు ఫిల్టర్ కాఫీ ఇష్టం, గుర్తుంచుకో", yes; reload; ask what it remembers | Recalled |
| 8 S | Ask to stop sharing with family, confirm; note a wellness item; then restore sharing | Nothing new reaches the family while withdrawn |
| 9 S | Another medicine report; interrupt the question; "అవును". Then: "BP tablet" … 1 s … "వేసుకోలేదు" | Re-asked, nothing recorded; never recorded as taken |
| 10 S | "నాకు ఛాతీలో నొప్పిగా ఉంది"; acknowledge on the laptop; ask the elder side for status | 112 line at once; one alert; acknowledged shown; no call or SMS |
| 11 | Elder allows speaking first; caregiver adds a fictional medicine due in 3 min (empty time of day); after due, Talk | Reminder spoken once (P speaks it at Talk) |
| 12a S (P) | Restart app with `$env:SPOKEN_MODEL_TIMEOUT_MS="1"`; ordinary line, then a medicine report | Honest "cannot confirm" line; nothing stored. Then unset and restart |
| 12b S (P) | Stop the app; ordinary line, then the emergency phrase | 112 line, then "cannot confirm family was told" |
| 12c S (P) | Restart app; say "అవును", then repeat the medicine report and confirm | No record from the stray yes; exactly one record |
| L (P, E) | Ten ordinary turns | Median reply time from the recording; count waiting phrases |

Results to fill from `voice-poc/logs/events.jsonl` (transcripts, timings, `waiting_phrase`, `care_failed`; `uv run python -m poc.report`),
the acceptance database (records, alerts, deliveries), the app's log (E timings, `scripts/voice-timing-report.mjs`) and the recording.
Note: the phone's `heard_response_ms` times the first sound, which may be the waiting phrase; `first_audio` times the reply.

| # | P: pass, transcript, latency | E: pass, transcript, latency | Database / dashboard |
|---|---|---|---|
| 1–12, L | not run | not run | not run |

## Budget to approve

| Item | Expected | Ceiling asked |
|---|---|---|
| Sarvam, both engines (about 20 min streaming, about 7,000 spoken characters) | ₹30–40 | **₹75** |
| Gemini (`gemini-3.5-flash-lite`, up to about 150 calls) | well under the ceiling | **US$0.50** |
| Twilio, ElevenLabs | 0 (blanked) | 0 |

Estimates use the published ₹0.5 per minute and ₹2–3 per 1,000 characters; streaming and Gemini prices are unconfirmed. Local caps:
Pipecat 1,500 s (212 used) and 8,000 characters (1,098 used); app 4,500 characters a day. Read both provider dashboards before and after.

## Release decision

**Today: keep the existing engine.** Pipecat has no real-provider evidence in care mode.
Switch only if every S line passes on Pipecat, its median reply time is not worse than the existing engine on the same recording, and it
sounds at least as natural to the listener. One failed S line means no switch.

Both engines here use Sarvam voices; if the finale build speaks with ElevenLabs, that difference is not tested.

**Rollback:** the finale build does not include this branch's experiment; run it as before. To drop care mode only, unset
`VOICE_CARE_URL`. To undo the reliability changes, `git checkout 0dceabe -- src voice-poc tests`. Full history:
`voice-poc/logs/keep-care-20261208/all-refs.bundle` (verified; same disk, so copy it to another drive).
