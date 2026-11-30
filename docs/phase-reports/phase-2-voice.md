# Phase 2: voice identity and conversation (V1 + V2) report

Date: 28 Nov 2026. Status: **built and tested; human listening still pending.** No claim is made that any quality target (4.5/5) is met.

## What was built
| Area | Change |
|---|---|
| Voice | `src/server/providers/elevenlabs.ts`: one fixed voice (Alice, `Xb7hH8MSUJpSbSDYk0k2`), model `eleven_v3_conversational`, speed 0.9, streaming MP3. `TTS_PROVIDER` / `selectTts` chooses the engine explicitly; no run-time switching to another voice |
| Credits | Estimated cost (0.5 credit per character) is reserved in Postgres before every call: daily (default 600) and 30-day (default 2,500) caps. At the cap nothing is sent; the elder sees the reply text and "AVoiceAway's voice is resting". Actual cost was read from the `character-cost` header during evaluation |
| Reply contract | The model returns `{mode, emotion, text}`. Code enforces: one question at most, none in a `listen` reply, none right after a question, no brackets, tags, markdown or stage directions. Mode and emotion are stored (migration `0001`) |
| Speech renderer | `src/server/voice/speech.ts`: only tested tags (`[softly]`, `[laughs]`); laughter downgraded to soft near pain, loss or loneliness; tags exist only in what is sent to the voice engine; "112" is spoken as words |
| Persona v2 | Listening rules (not a question every turn, let stories continue, never assume mood, gentle humour, calm for confusion and frustration, slow rhythm), and a rule that AVoiceAway cannot see the person's screen |
| Emergency | Same deterministic detector, no model call. Wording is warmer and still says AVoiceAway cannot call anyone and the person must press the red button. The reply is labelled "Fixed safety guidance". Stored recordings play only if a person approved them (`manifest.json`) |
| Unchanged | Sarvam speech recognition, Gemini or Claude conversation, the static Call 112 button, household isolation, consent, keyless startup |

## Measured (live, this machine, synthetic people)
From `docs/phase-reports/live-conversations.json` (16 turns, 9 scenarios):
- Conversation model reply: about 0.8 to 1.7 s (typically 0.85 s).
- ElevenLabs time to first audio byte: **0.23 to 0.63 s**, typically 0.3 s.
- So the reply starts roughly 1.2 to 1.5 s after the text reaches the server, plus speech recognition (not part of this typed run) and the browser's own start-up. True end-of-speech to first sound on a real microphone is **not measured yet**.
- Credits: about 28 per reply; emergency guidance about 85 to 107 per language when generated live.
- Gemini's free tier returned a rate-limit error once in 16 turns (shown to the user as a clear message).

## Tests
- Unit 230, integration 67, browser 13 pass; typecheck and lint clean (4 warnings in scripts).
- Keyless Docker Compose (separate project, all keys blank): healthy; a typed emergency still returns the fixed guidance; normal turns return a clear "key not set" message; emergency audio returns 503 until a recording is approved.

## Findings from reading the live replies
- Fixed: the model gave button-by-button phone steps for a device it cannot see (rule added). It also produced one non-word in Hindi ("लीकोम"); a rule asks for real, simpler words, but this can still happen and needs native review.
- Mode variety is low (mostly `continue`); questions are rarer than before, which was the aim, but this needs human judgement.
- Telugu and Hindi replies were not reviewed by a native speaker.

## Not done / needs you
1. **Emergency pronunciation** is not approved. Seven candidates (digits vs words for "112", three Telugu variants) are in `voice-audition/el/emergency/index.html`. Choose, then run `node scripts/voice-cache.mjs approve te=<variant> hi=<variant> en=words`. Until then the app speaks emergency guidance live (needs the key and credits).
2. Human ratings of the live conversation page `voice-audition/live/index.html` (naturalness, warmth, right feeling, pronunciation, tag spoken aloud).
3. "Same person across languages" is still unanswered. Alice is a premade, non-Indian-accented voice.
4. Audio redistribution: ElevenLabs free tier requires attribution and non-commercial use. Stored clips are in `assets/voice/cache/` and are not committed unless you ask.
5. Hands-free listening, barge-in and end-of-speech detection were not built (V3, out of scope).
