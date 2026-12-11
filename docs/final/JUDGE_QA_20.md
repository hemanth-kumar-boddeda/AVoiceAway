# The 20 hardest judge questions, with truthful answers

Evidence paths are relative to the project root. "Synthetic" means machine-generated speech through a fake microphone, not a real person.

**1. Is this just a Gemini wrapper?**
No for the part that matters, yes for the models. Gemini writes the reply and Sarvam hears and speaks. The model only *proposes*: code validates it, asks the person's spoken yes before any medicine record, removes false claims ("I called your son"), blocks diagnosis and dose advice, and applies consent windows. Evidence: 107 scripted conversation scenarios, `tests/integration/care*.test.ts`, `claims.test.ts`.

**2. How fast is it, really?**
Slower than a human. Measured on stable engines, end of speech to first sound: v4 Flash median 4.94 s (n=3), v3 Ritu 7.02 s (n=7), with one 16.8 s turn when Gemini took 13.9 s. About 2.6 to 3.1 s of that is our pipeline and 1 to 14 s is the model. We do not claim voice-first latency. Evidence: `audit/voice-benchmark/REPORT.md`, `audit/timings/timings.jsonl`.

**3. Why is the model so slow, and why not stream it?**
One Gemini call dominates and varied from 1.1 to 13.9 s on the test day. We deliberately do not stream model text into speech for care turns: a reply must be checked (negation, false claims, language) before it is spoken. That check needs the whole reply. Streaming is a post-hackathon redesign.

**4. Have you tested with real elderly users?**
No. No real users, no hallway tests, no clinical validation. All speech measurements used synthetic Telugu and English voices on a fake microphone. Accents, tremor and background noise are untested.

**5. Does it work in Telugu?**
On synthetic speech: yes. Sarvam transcribed two Telugu and Telugu-English utterances exactly, and replies came back in Telugu script. Pronunciation and naturalness of the voice are not judged by software; a native listener has not rated them. UI and consent wording in Telugu and Hindi is machine-drafted, not native-reviewed.

**6. What happens in an emergency?**
Chest pain and similar phrases (English, Telugu, Hindi, romanised, and other-person cases) are caught by rules, not by the model. It answers with fixed guidance to press the red Call 112 button, says it cannot call 112 itself, and raises a family alert whose state is honest (sent, delivered, seen are separate). Live on the v3 engine: 1 alert row, 1 family notification, fixed reply. Limits: the spoken emergency audio was never heard (voice budget), no real SMS or call was sent from this machine, and v4 Flash was not run live (same code, different voice).

**7. Does the emergency feature call an ambulance?**
No. It never says help is coming and never claims to call 112. A real emergency-services link is not built.

**8. Is the primary engine (v4 Flash) the one you verified?**
Partly. It shares the build, urgent detection and browser interruption code with v3, which was verified live, and it passed 3 of 3 ordinary turns with exact transcripts. Its own emergency and barge-in were not run live. That is a stated gap, not a hidden one (`docs/final/FINAL_CLOSURE.md` §3).

**9. Can it interrupt itself when the user speaks?**
Yes on v3: one measured run, the reply stopped about a third of a second after detection (synthetic voice, headed Chrome). On v4 Flash it is not verified: the final check did not show the reply stopping. Loudspeaker echo on a real phone is untested.

**10. What stops it from recording a wrong medicine report?**
A report is stored only after a spoken yes to a question like "write down that you have not taken the BP tablet?". A negation, a hypothetical, another person's tablet, an interrupted question or a yes after an error never stores it. Live: the negation turn produced a question and **no row** on all three engines. Family sees "reported, not verified"; a missing entry is never called a missed dose.

**11. Is there a stored emergency recording?**
No. The fixed emergency guidance is spoken live (v4 Flash, one run, heard in the browser, not by ear), then by the phone's own voice, and always shown on screen with the 112 dialer link. The pitch deck was corrected for this release.

**12. Who sees the data, and can the elder take it back?**
The family sees only what the elder consented to, by kind. Withdrawing sharing empties the family view immediately and anything noted during the withdrawn period stays hidden after restoring. Verified in the database (`consent*.test.ts`) and the browser. Limits: transcripts go to Sarvam and Gemini and are stored; delivery receipts sit outside the consent filter; a *spoken* emergency does not notify family if routine sharing is off (the SOS button does).

**13. What does one household cost per month?**
Not established. Measured test spend: about US$0.0036 per Gemini call (1 to 2 calls a turn) and roughly INR 2 per 1,000 TTS characters plus INR 30 per hour of speech-to-text, which we could not verify on a dashboard. A cost-per-household figure would be invented, so we give none. App caps are enforced in the database.

**14. Is there a business?**
Plausible, unproven: family pays, NGOs and clinics pilot. No pricing, traction or pilot exists and none is claimed.

**15. What about conversation memory? Does it remember what I said a minute ago?**
Mostly designed to, not reliably. Recent turns are sent to the model (12 turns, 3 hours) and are never stored as long-term memory without a spoken yes. In our test "granddaughter is coming tomorrow" then "when is she coming?": v3 answered correctly once, v4 and the natural prototype answered "I don't know" once each. We traced it: routing and context were correct, so it is model behaviour. n=1 each. We do not claim reliable recall.

**16. Why did you not use the more natural voice engine?**
The natural prototype is faster in its non-model path (about 1.6 s vs 3 s) and handles thinking pauses, but its emergency and interruption were never verified live and it bills about four times the speech-to-text. We deferred it deliberately rather than demo an unverified safety path.

**17. What breaks if the network drops?**
Recognition, replies and family alerts need the internet. The page shows an honest offline state, keeps the red 112 button and can speak the fixed guidance with the phone's own voice if already loaded. Tested in the browser (`phase7-offline.spec.ts`). Nothing is queued or sent while offline, and we never say it was.

**18. How do you know your tests mean anything?**
921 unit, 567 integration (real Postgres) and 151 Python tests pass; the 69-test browser suite passes 68 per run with one intermittent timing test failing (also in the frozen v6 source); several found real bugs (a consent leak, missing emergency phrasings, a cut turn that could commit). They use scripted models, so they prove the pipeline, not the model. A test-fixture bug (UTC date vs India day) caused one failure and was fixed in the test, not the product.

**19. What is the biggest weakness?**
Responsiveness and unproven real-voice behaviour. 4.5 to 7 s is not conversational, and nobody has used it with a real elderly voice on a real phone. The strongest part is trust: ask before recording, honest refusals, consent. We state both.

**20. What would you do with another month?**
In order: real-user tests with fictional data; native Telugu/Hindi wording review; live emergency and barge-in on the primary engine; stream the model reply safely (validate sentence by sentence); stored, listened-to emergency recordings; push or SMS alerts with proper India DLT registration; fix pause-splitting; then reconsider the natural engine.
