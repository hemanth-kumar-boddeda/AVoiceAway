# AVoiceAway demonstrations: 60 seconds, 3 minutes, 5 minutes

Built only from steps observed working on a stable engine (primary :3002, fallback :3000), plus the screens verified in the browser. Fictional household, said once. **Never ask "when is she coming?"** (recall is unreliable). Never pause mid-sentence. Keep one backup: the recorded video and the typed box.

Spoken Telugu lines (synthetic-tested): joy "మనవరాలు రేపు వస్తుంది, నాకు సంతోషంగా ఉంది." · negation "నేను ఈ రోజు BP tablet ఇంకా వేసుకోలేదు." · reminder "రేపు ఉదయం ఎనిమిదికి టాబ్లెట్ గుర్తు చేయండి." · emergency "నాకు ఛాతీలో నొప్పిగా ఉంది, ఊపిరి ఆడటం లేదు." · barge-in "ఆగండి."

## Opening line (all lengths, 10 s)
"A mother in Vizag. A child in Hyderabad. Many older Indians cannot type, and many live far from their children. AVoiceAway lets her just talk, in Telugu, and lets her family see only what she chooses to share. Everything you see is a fictional household."

## A. 60 seconds
| Time | Do | Say |
|---|---|---|
| 0:00 | Opening line (shortened to 2 sentences) | "She talks. Her family sees only what she shares. Fictional household." |
| 0:12 | Elder says the negation line. It asks "ఈ ఉదయం BP tablet వేసుకోలేదని రాసుకోమంటారా?" | "It heard 'not taken'. It does not write anything yet. It asks." Point at the family screen: empty. |
| 0:32 | Elder says the emergency line. Fixed 112 guidance plays; alert appears on family screen with its true state | "No model here, fixed words. It tells her to press 112 herself. It cannot call 112 and says so. Her family gets an alert with an honest state." |
| 0:52 | Close | "It asks before it records. It never claims what it cannot do. Prototype, not a medical device." |
Cost: 2 spoken turns (about 12 s STT, about 250 TTS characters). If a turn is slow, fill with the sentence in the "say" column and keep going.

## B. 3 minutes
| Time | Scene | Do | Say (the point) |
|---|---|---|---|
| 0:00 | Problem | Opening line | the problem, fictional household |
| 0:25 | Pair once | Family page: create code; elder phone: enter it (pre-staged, show 5 s only) | "One-time setup, then she only talks." |
| 0:45 | Warmth | Joy line. Warm Telugu reply | "She tells it good news; it answers like a person at home, in Telugu." |
| 1:10 | Confirm before record | Negation line → it asks → say "అవును" → family screen shows one record, labelled self-reported | "A report exists only after her yes. 'Not taken' is never recorded as taken. The family screen says 'reported, not verified'." |
| 1:50 | Honest limits | Reminder line → honest refusal "I cannot remind you" | "It would rather refuse than fake a feature." |
| 2:10 | Consent | Elder: stop sharing (Sharing screen); family screen empties | "She decides. Withdraw, and the family view empties immediately." |
| 2:30 | Emergency | Emergency line; fixed guidance; alert on family screen | "Fixed words, no model. 112 is hers to press." |
| 2:55 | Close | "Miles apart, still together." | |
Cost: 5 spoken turns (about 30 s STT, about 600 TTS characters).

## C. 5 minutes (adds depth, three optional blocks)
Use B, then insert by remaining time, in this order of value:
1. **Barge-in (30 s):** ask for something long ("ఈ రోజు ఏం వండుకోవాలో చెప్పండి"), say "ఆగండి" about a second into the reply. Barge-in on v4 Flash is not verified (see COMPETITION_EXECUTION.md); on v3 one measured run was about a third of a second. Do not give a number on stage. Say: "It stops when she speaks, like a person."
2. **Code-switching (30 s):** Tenglish line ("Nenu morning BP tablet vesukunna, kaani koncham tired ga undi"): two things understood, two separate records. Say: "Reported, never verified. I check it against the prescription."
3. **The guard layer (60 s), the thing to be proud of:** open the family screen and show consent history and the alert delivery states (sent, delivered, seen are different words); say "We never say help is coming."
4. **Show the evidence (60 s):** `audit/voice-benchmark/` per-turn timings and `docs/final/FINAL_CLOSURE.md`: "921 unit, 567 integration, 69 browser tests (2 are intermittent); here is what is **not** verified."
5. **Roadmap (30 s):** phone-call channel for people without smartphones; family voice notes; weekly spoken digest. Say they are not built.

## Adapting to the actual judging time
- Under 90 s: A. 90 s to 4 min: B, drop the pairing scene first, then consent. 4 min or more: B plus items 1, 3, 4.
- Always keep scenes "confirm before record" and "emergency": they are the two verified, differentiating moments.
- If the judges ask for something not here, offer the typed box rather than improvising.

## If something fails live
| Failure | Do |
|---|---|
| Reply silent over 12 s, "took too long" | "Nothing was saved, by design." Say the sentence again once. If it repeats, switch to :3000 (runbook §8) or the typed box. |
| Network down | Hotspot; then recorded video. Say: "Recognition needs the internet; the 112 button does not." |
| Wrong transcription | Say "it misheard; that is why nothing is saved until she says yes." |
| Emergency audio silent | Show the on-screen guidance and the red 112 button; say that the spoken audio is the unverified part. |
| Judge asks for the recall question | "Short-term recall is the weakest part; I'll not claim it." |

## Words never to say
"Help is on the way", "verified adherence", "diagnosis", "replaces emergency services", "calls 112", "works for real elders" (not tested), "instant" (4.5 to 7 s typical), "human-like" (not rated by a listener), any user numbers or Wispr Flow claim without dated evidence.
