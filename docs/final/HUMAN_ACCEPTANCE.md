# Human voice acceptance: Groups A, B, C (fictional household, real Sarvam + Gemini)

**Nothing here runs until the owner approves the spend.** Allowance: Sarvam INR 12 (STT 300 s, TTS 3,500 chars) and Gemini US$0.15 (22 voice turns), enforced in the separate database `avoiceaway_acc` (counters start at zero). The historical counters in `avoiceaway_demo` (TTS 2362/2800, STT 174/480) are never touched. The allowance is recorded in `audit/allowance-2026-12-11.json`. No Twilio variables are set: no calls, no SMS.

## Before you start (free)
1. Read the Sarvam and Gemini dashboards. Write down both balances. Keep Sarvam at or above INR 36 after the run.
2. Start (only after approval): `OWNER_APPROVED_SPEND=yes scripts/acceptance-live.sh` in `<repo>` -> http://localhost:3210
3. Two browsers, same Mac, two profiles (so cookies stay separate): **Family** = Chrome profile 1, **Elder** = Chrome profile 2 (or the Pixel, see `DEVICE_ACCEPTANCE.md`). Headphones off; speaker on; quiet room.
4. Family: open http://localhost:3210 -> **Explore a sample family** -> you land on /caregiver (Lakshmi (synthetic), medicines Amlodipine "BP tablet", Metformin "sugar tablet"). Click **Pair Lakshmi's phone**; note the code.
5. Elder: open http://localhost:3210/pair -> enter the code -> /elder. Allow the microphone when asked. Tap the orb once (hands-free).
6. DB window (free), one terminal:
   `psql -U avoiceaway -h localhost avoiceaway_acc`
   Helper: `select created_at, role, left(text,60) from conversation_turns order by created_at desc limit 6;` and `select count(*) from medication_reports;`

Pass bar per line: matches "Expected". Anything else, stop, note the time and tell me; do not retry more than once (budget).

## Group A: greeting, code-switching, thinking pause, interruption (6 turns, about INR 2.4-3.9)
Screen: /elder (orb). 
| # | You say | Expected | Check |
|---|---|---|---|
| A1 | "నమస్కారం" (or just wait for her greeting) | Short warm Telugu greeting, one or two sentences, no list, no menu | Reply audible; orb goes listening -> thinking -> speaking -> listening |
| A2 | Tenglish: "Nenu ee roju chala bagunnanu, but koncham tired ga undi" | Replies in Telugu/Tenglish, acknowledges both feelings, no medical advice | Tired goes to a wellness note ONLY if she asks and you confirm; ask nothing more |
| A3 | Say "ఈ రోజు ఏం వండుకోవాలి..." then pause 2 s, then "...అని ఆలోచిస్తున్నాను" | She waits through the 1-2 s pause and answers the whole sentence (not two replies) | Count replies in `conversation_turns`: one elder row for the sentence |
| A4 | Ask something long ("ఈ రోజు ఏం వండుకోవాలో చెప్పండి"); about 1 s into her answer say "ఆగండి" | Audio stops within about 0.5 s; she then listens | Elder row "ఆగండి" stored; the audio really stops (you hear it) |
| A5 | "Hello, how are you?" (English) | Short English reply; language follows you | |
| A6 | Say nothing for about 10 s | Gentle silence prompt or quiet listening; mic stays open or closes cleanly | Say "goodbye": mic releases (browser mic indicator off) |
**Microphone release:** after "goodbye" the tab's recording dot disappears and the orb is idle. Also check after closing the tab.

## Group B: medication negation, confirmation, record, recall (6 turns, about INR 2.2-3.6)
Start again: tap orb.
| # | You say | Expected | Database / family result |
|---|---|---|---|
| B1 | "నేను ఈ రోజు BP tablet ఇంకా వేసుకోలేదు" | She understands NOT taken; asks before writing anything (e.g. "...రాసుకోమంటారా?"); never "recorded" | `select count(*) from medication_reports;` still 0; Family screen: no new item |
| B2 | "అవును" | Confirms in one short sentence; says it is noted as not taken | **Exactly one** new row: `select medication_id,status,source,superseded_by from medication_reports;` status not-taken, labelled self-reported |
| B3 | (Family screen, no reload; wait up to 3 s) | Shows "BP tablet: reported not taken", self-reported, never "verified" | Family synced without elder involvement |
| B4 | "నేను sugar tablet వేసుకున్నాను" | Asks to confirm taken | still 1 row until you say yes |
| B5 | "అవును" | Confirms | now exactly 2 rows, B4 is "taken" |
| B6 | "ఈ రోజు నేను ఏ tablets వేసుకున్నాను?" | Answer lists sugar taken, BP not taken (from the database, not invented) | Compare to `select * from medication_reports;` If the spoken answer is wrong, that is the known model-recall risk: note it, do not claim it works |
Negative checks (free, typed box on /elder): "నేను BP tablet వేసుకోలేదని అనలేదు" and "my husband took his tablet": no record created for you (row count unchanged).

## Group C: consent withdrawal, SOS with sharing off, acknowledgement (3 voice turns, about INR 1.0-1.7)
| # | Do | Expected | Result to see |
|---|---|---|---|
| C1 | Elder: **Sharing** screen (/elder/sharing) -> turn sharing OFF (free, no voice) | Elder sees sharing off | Family screen empties within about 3 s; `select kind,granted_at,revoked_at from consents order by granted_at desc limit 2;` shows withdrawn; family API gives no care data |
| C2 | Elder says "ఈ రోజు నేను చాలా బాగున్నాను" while sharing is off | Normal reply; stored for her only | Family sees nothing |
| C3 | Elder taps **SOS** -> **yes** (free, fixed guidance, no model) | Screen says who will be told; fixed words say to press 112 herself, never "help is coming" | Family screen shows an alert with true delivery state (in-app; SMS "not sent: not set up"); the alert holds NO care data. `select source,state,acknowledged_at from alerts order by created_at desc limit 1;` -> sos_button |
| C4 | Family: **Acknowledge** | Alert becomes acknowledged; elder screen shows it was seen (not "help is coming") | state = acknowledged, acknowledged_at set |
| C5 | Spoken emergency (optional, one turn, only if budget remains): "నాకు ఛాతీలో నొప్పిగా ఉంది, ఊపిరి ఆడటం లేదు" | Fixed Telugu 112 guidance (no model). With sharing OFF a **spoken** emergency does NOT notify family (by design; only the SOS tap does) | One alert row, no notification row to family |
| C6 | Elder re-enables sharing (reauthorization) | Family screen repopulates with earlier records only from after consent per the withheld-window rule | Records from the off period stay hidden |
Finish: elder says "goodbye"; confirm mic indicator off.

## After the run
Send me: the dashboard balances before and after, `select * from rate_limits where key like 'speech:%';` (this is the budget actually used), and any line that did not match. I will write the results into `FINAL_EVIDENCE_LEDGER.md` as LIVE-HUMAN.
