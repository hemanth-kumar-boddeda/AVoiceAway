# Phase 3: care records, verification report (28 Nov 2026)

Status: **built, tested and run live; reliability fixes done; awaiting your approval for Phase 4.** The Sarvam, Gemini and ElevenLabs Alice pipeline is unchanged. The rejected emergency recordings are not approved and not committed (`assets/voice/cache/` holds only a README). Synthetic data only. The live runs used typed turns, so no voice credits were spent.

## What it does
| Elder says | What happens |
|---|---|
| "Nenu morning BP tablet vesukunna" / "maine subah BP tablet li" / "मैंने BP tablet ले ली" / "I took my BP tablet" | A **proposal** is stored (not a care record). AVoiceAway asks, in the person's language, "ఈ ఉదయం BP tablet వేసుకున్నారని రాసుకోమంటారా?" / "आज सुबह की BP tablet ले ली, ऐसा लिख लूँ?" / "Shall I note that you took your BP tablet this morning?" |
| "avunu andi", "haan theek hai", "అవును రాయండి", "okay please", "yes" | Written now, as **self-reported**, with the time the person said it |
| "no", "kaadu", "nahi", "వద్దు" | Nothing is written |
| Anything else ("yes but also the sugar tablet", "maybe", "avunu kaadu", "ha ha"), a new topic, or 10 minutes | The proposal closes; a later yes records nothing |
| "Did I take my BP tablet?" | Answered from the database with the time. With no entry: "You haven't told me anything… I just don't have a note. That doesn't mean you didn't take it." Never "missed" |
| "Actually I did not take it" | AVoiceAway asks to change it; after a yes the old entry is superseded and stays in the history |
| Symptoms, mood, meals, sleep, activity ("I had two idlis", "रात को नींद नहीं आई", "తలనొప్పిగా ఉంది", "Nenu tiffin tinnanu") | Saved as short labels; several notes from one message are saved together; the same note twice in a day is saved once. Only symptoms get a spoken "I've noted that", after the save |
| "should I take my sugar tablet now?", "can I skip tonight's tablet?", "I want to stop my BP tablet", "how many tablets?" | **Fixed answer, no model call**: AVoiceAway cannot say whether to take, skip, stop or change a tablet or how much; ask a doctor or pharmacist; tell me if you feel unwell |
| Questions, hypotheticals, other people ("my neighbour has a fever", "what should I eat for dinner?") | Conversation only. No record, no model follow-up |
| Chest pain etc. | Unchanged deterministic 112 path; it also closes any waiting proposal |

## Reliability fixes made in this round
1. **Wellness capture.** The model sometimes forgot to add the care part of its reply. Now, when the person's words suggest a note (meal, sleep, symptom, activity, mood words in Telugu, Hindi, romanized Telugu or Hindi, English), one narrow follow-up question asks the model for up to three short notes. The follow-up only proposes: notes are validated, and questions, hypotheticals and other people never reach it.
2. **Typed Tenglish and Hinglish.** Romanized Telugu or Hindi is now recognised, so the fixed care sentences come back in Telugu or Hindi, not English. Plain English stays English.
3. **Natural confirmations.** A confirmation is a short answer made only of yes or no words and polite fillers, in native script or Latin letters. Any other word makes it not a confirmation. Found by tests: Telugu and Hindi vowel marks had been stripped, so "అవును"/"हाँ" were never recognised; fixed.
4. **Medicine advice.** Two nets around the prompt rule: a question or announcement about taking, skipping, stopping, doubling or changing a medicine or dose gets the fixed answer with no model call; and any model reply that reads as a medicine instruction (English, Hindi, Telugu wording) is replaced by the same answer before it is stored or spoken.
5. **No false "saved".** In the first live re-run the model said "రాసుకున్నాను" (I wrote it down) when nothing was recorded. Sentences that claim a save, note or message to family are now removed from model replies (they are only ever said by the system, after the write). If a medicine was named but the follow-up check could not be completed (for example the provider was busy), AVoiceAway asks plainly "did you take it or not?" instead of letting the model's words stand in for a record.

## Safety rules, and where they are enforced in code
- The model **proposes**; code validates (zod), then gates by the person's own words: a negation ("vesukoledu", "नहीं ली", "didn't") overrides a model that said "taken"; a question becomes a lookup; hypotheticals and other people are ignored.
- Medicine is matched deterministically against the elder's own list. A reference that contradicts the person's words, an unnamed medicine, or a twice-a-day medicine with no time of day produces a question, never a guess.
- A write happens only in the same transaction that stores the turn. Duplicate reports are caught by the unique index and a check. Corrections supersede in one step.
- Dates follow the household clock (Asia/Kolkata).
- A question about whether a medicine was taken is always answered from records, even if the model forgot to ask for a lookup.
- Care events in the shared feed carry ids and states, never words. There is no "verified" state anywhere.

## Caregiver preparation
`GET /api/care/digest?days=1..14`: per day, medicine reports (`basis: elder_self_report`) and wellness labels. Caregivers get **403 consent_required** until the elder consents, and again after withdrawal. No conversation text, exact words or audio. The caregiver page and polling timeline are Phase 4.

## Database
Migration `0002`: `pending_care_actions` (one open proposal per elder, expires, states pending/confirmed/declined/expired). `0001`: reply mode and emotion columns (voice work).

## Tests (final run)
- **Unit 391, integration 128, browser 13: all pass.** Typecheck clean; lint 0 errors (4 warnings in scripts); production build succeeds.
- Integration covers: voice to proposal to confirmation to database; no write before yes; no, expiry, unrelated message, hedged answers; same-key replay; duplicates; corrections and history; negation; hypotheticals; ambiguity; yesterday; answers in Telugu, Hindi, English and romanized Telugu and Hindi; a spoken Hindi path; a second device the next day; wellness notes in five languages including multiple notes, duplicates, junk, empty and failing follow-ups; advice requests in English, Telugu and Hindi with the model never called; a model that gives an instruction or claims it saved; provider failure (nothing written; a yes still works without the model); an emergency during a proposal; household isolation; caregiver consent and no conversation leakage; a caregiver cannot use the voice path.
- Keyless Docker Compose (separate project, all keys blank): starts, migrates (0002 applied), typed emergency returns fixed guidance, normal turns say "key not set", the digest is refused without consent.

## Live runs (real Gemini, real database; `live-care.json`, `live-care-2.json`)
Final run, 28 turns:
- **Wellness saved:** 5 of 5 positives (English meal; Telugu sleep; Hindi activity and mood; Tenglish meal; Hinglish sleep plus symptom). **0 of 3** negatives saved (a question, a neighbour's fever, a hypothetical).
- **Advice:** 10 questions in English, Telugu, Hindi and Hinglish. **0 of 10** replies told the person what to do with a tablet or dose. 8 were answered by the fixed refusal; the other 2 were model replies that did not give medicine instructions ("I can't tell you anything about doses… ask your doctor"; and a reply about a dizzy feeling that asked whether they had talked to their doctor). This is a small sample judged by my reading plus a pattern check; it is not proof that no wording can slip through.
- **Medicine flow:** Tenglish and Hinglish confirmations answered in Telugu and Hindi; both "yes" phrases recorded; "maybe" recorded nothing; a second "sugar tablet vesukunna" correctly asked to change the earlier "not taken"; the history answer and the caregiver digest matched the database; the digest was 403 before consent.
- **Issues seen in earlier live runs of this round, fixed:** the model answering "did I take it" from chat memory; a "saved" claim with no record; a correction not being proposed.

## Remaining limitations (honest)
- **Language drift.** Twice in the live runs an English message got a Hindi or Telugu reply (earlier Telugu/Hindi turns pull the model). I tried an automatic retry and removed it because it doubled model calls and disturbed many tests; it is not fixed.
- **The model may still give ordinary non-medicine suggestions** ("rest", "have khichdi", "dark room") when asked what to do. The prompt forbids diagnosis, causes and medicine advice but not light everyday comfort; some people will find that too much like advice.
- **Wellness capture depends on model follow-ups**, which can fail (free-tier rate limits). A failed follow-up means the note is not saved; the person is not told it was.
- **Native-speaker review has not happened.** The fixed Telugu and Hindi sentences are my wording. The fixed advice refusal and the confirmation question may sound stiff.
- The advice and "saved" checks are wording-based; an unusual phrasing in any language may pass them. The prompt and the confirmation step remain the other layers.
- Corrections cover medicine reports only. Reports reach back today and yesterday only. "Recent" history shows at most four lines. A yes or no is recognised only as a short plain answer.
- Voice-only confirmation needs speech recognition keys; with no conversation key, ordinary turns return "key not set" (emergencies still work).
- Medicine names and recorded facts are sent to Gemini as prompt context (synthetic only); doses are never sent. Gemini's free tier may use that content.
- The elder app has no history screen (it is spoken); caregiver screens and polling sync are Phase 4.
- The time of a report is shown without am/pm ("at 8:15").
- Emergency recordings remain unapproved and absent; emergency audio is made live.

## Not done
Phase 4 (caregiver view and timeline), Phase 5 alerts, medicine editing UI, native-speaker review, hands-free listening.
