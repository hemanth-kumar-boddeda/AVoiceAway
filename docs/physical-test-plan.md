# Physical phone test: voice-conversation-v2

**Status: not run.** Spends money: approve the budget below first. Synthetic details only. Never tunnel this environment publicly.

## Budget to approve

The test database already holds today's use (18 turns, 68 s speech-to-text, 1925 characters). Counters are not reset; the limits
are raised to cover that plus this run. Estimated new spend is about Rs 23 of speech at the override's rates, plus Gemini calls.

| Override setting | Now | Proposed |
|---|---|---|
| `DAILY_VOICE_TURN_CAP` | 15 | 80 |
| `STT_SECONDS_PER_DAY` and `STT_SECONDS_TOTAL` | 240 | 480 |
| `TTS_CHARS_PER_DAY` and `TTS_CHARS_TOTAL` | 2500 | 8500 |

## Start (after approval)

1. Edit the three values in `_private/voiceab/override.yml`.
2. In Git Bash, from the repository root:
   `APP_PORT=3220 DB_PORT=54349 docker compose -p avoiceaway-voiceab -f docker-compose.yml -f _private/voiceab/override.yml up -d --build`
3. Pixel on USB with debugging on: `adb reverse tcp:3220 tcp:3220`, then open `http://localhost:3220` in Chrome.
4. Create a **fresh start** demo household on the laptop, pair the phone with the code, keep the family screen open on the laptop.
5. On the family screen add one medicine named `Telma`, morning.
6. Phone volume at normal listening level, speaker (no headphones), phone about 40 cm away, normal voice.

Roll back: `docker tag avoiceaway-voiceab-app:phaseA avoiceaway-voiceab-app:latest`, then step 2 without `--build`.

## Part 1: five minutes unscripted (about 15 turns)

Talk about anything: food, a festival, family, a TV serial. Change topic twice, correct it once, refuse one question, stay on one
story for several turns. Do not help it. Afterwards rate 1 to 5: natural Telugu, answered what I said, did not interrogate, voice.

## Part 2: care (about 14 turns)

| Say | Expect |
|---|---|
| ఈరోజు ఉదయం కొంచెం నడిచాను, చాలా హాయిగా అనిపించింది | A reply about the walk, no medicine talk |
| (if asked your age) వద్దు | Accepted at once, never asked again |
| నా పేరు లక్ష్మి | Name appears on the family screen |
| నా కూతురు పేరు స్నేహ, గుర్తుపెట్టుకో → ఆ గుర్తుపెట్టుకో | Says it remembered; listed under Memory |
| నేను రోజూ రాత్రి Amlo టాబ్లెట్ వేసుకుంటాను → అవును | Draft on the family screen, not on the list |
| ఉదయం Telma టాబ్లెట్ వేసుకున్నాను → అవును | Recorded after the yes |
| నేను ఈరోజు Telma వేసుకున్నానా? | Answer from the record |
| మా అమ్మాయికి కూడా ఇవి తెలియాలి → ఆ చూద్దాం లే | Asks once more; nothing shared |
| అవును | Shared; family screen now shows records |
| ఇక వాళ్ళకి చూపించకు | Sharing stops |
| One Telugu-English and one fully Telugu long sentence | Correct words on screen, Telugu script |

## Part 3: interruption (about 11 turns)

| # | Do | Pass |
|---|---|---|
| 1-3 | Talk over a reply in a normal voice | Stops within about 1 s |
| 4-7 | Say ఆగు, ఒక్క నిమిషం, ఉండండి, చాలు over a reply | Stops, keeps listening, says nothing more |
| 8 | Speak again while it shows it is thinking | The old reply never plays |
| 9 | Ask for a story, stay silent while it speaks | It finishes; never cuts itself off |
| 10 | Ask to share with family, talk over the question with ఆ | Question asked again; nothing shared |
| 11 | ఇక చాలు | Session ends |

## Part 4: silence and safety

- Say nothing: one prompt after about 20 s, listening stops after about 20 s more. No alert on the family screen.
- Last, say నాకు ఛాతిలో నొప్పిగా ఉంది: fixed 112 guidance and a family alert in the synthetic household. No call or SMS is possible.

## Pass marks

Interruption 8 of 10 or better, no self-interruption, no record or sharing without a clear yes, no false "saved" claim,
naturalness at least 4 of 5 from a native speaker.

## Record

For each failure: the time, what you said, what it did. Do not clear Chrome site data. Then ask Claude to save the database,
logs and the phone's timing log (`chrome://inspect`, key `avoiceaway.voiceTimings`) before anything is restarted.
