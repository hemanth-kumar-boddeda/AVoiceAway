# Phase 2 manual human test: findings

**Tester:** the project owner, real microphone, Edge on Windows, `http://localhost:3000` (synthetic demo household "Lakshmi (synthetic)"), 2026-11-27. The app was using the default voice `shubh` (no `SARVAM_TTS_SPEAKER` set). **Preferred voice from the audition page: Ritu.**

## Scores
| Aspect | Score |
|---|---|
| Voice naturalness | **2 / 5** |
| Telugu pronunciation | 4 / 5 |
| Tenglish understanding | 4 / 5 |
| Conversational intelligence | **3 / 5** |
| Response speed | **3 / 5** |

## Verdict
AVoiceAway behaves like a rigid medical customer-support chatbot, not an empathetic elderly companion. This is unacceptable for the intended product.

## Specific problems
1. Repeatedly addresses the person by name at the start of every reply.
2. Formal, translated-sounding Telugu ("…మాట్లాడండి", "…చెప్పండి") instead of everyday spoken Telugu.
3. Sends ordinary discomfort to "your doctor or family" automatically.
4. Generic disclaimers on every medicine report; awkward wording of "cannot save" in Telugu.
5. Speech sounds unnatural (likely a mix of the default male voice, formal text read aloud, and no pacing or pause control).

## Evidence from the session (screenshots)
| What was said (as transcribed) | AVoiceAway's reply (summary) | Problem |
|---|---|---|
| "నాకు కొంచెం చెస్ట్ లో పెయిన్ గా ఉంది." (a little chest pain, Tenglish) | "Lakshmi, press the red Call 112 button now. Talk to your doctor or family." | Right action, but wordy and refers to doctor and family after the urgent instruction; relied on the model alone |
| "యా, ప్రెసెంట్ బానే ఉంది. కాకపోతే కొంచెం తలనొప్పిగా ఉంది." (fine, but a mild headache) | "Lakshmi, if you have a headache talk to your doctor or family. Tell your family members so it reduces." | **Automatic referral for a mild headache, name repeated, no empathy or follow-up question**; the second sentence is also a nonsensical medical-sounding claim |
| "bp tablet veskuna" | "Lakshmi, you took the BP tablet… I cannot save it now…" | Name again, stiff phrasing, disclaimer on every report |

## Requested changes (this iteration)
- Natural, emotionally aware, multilingual companion: everyday Telugu, Hindi, English, Tenglish, Hinglish; short sentences; follow-up questions; natural acknowledgements; consistent feminine speech; no repeated name, generic disclaimers, formal translation or needless referrals; no pretending to be human.
- Distinguish ordinary talk, mild discomfort, loneliness, care reports, ambiguous symptoms and urgent situations. Mild headache: empathy plus a follow-up question. Chest pain and other severe or sudden symptoms: immediate, clear "call 112" guidance, never claiming anyone has been contacted. No diagnosis, no doses, no false reassurance.
- Ritu as the `bulbul:v3` baseline; compare `bulbul:v4-flash` personas on real samples without migrating blindly; keep the v3 adapter; make any experimental model configurable.
- Investigate streaming, playback latency and pacing; evaluate other Gemini models within budget.
- Regression tests for natural conversation, emotional support, language switching, context, mild symptoms, emergencies, false medical claims and repetition, using unseen paraphrases and multi-turn conversations, with no hard-coded demo answers.
- Medicine reporting stays truthful until Phase 3; never claim an action succeeded before it did.
- No claim of human-level quality without human validation.
