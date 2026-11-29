# Can AVoiceAway feel like a natural conversation? Assessment (28 Nov 2026)

Time-boxed desk assessment. No credits spent, no audio generated, nothing migrated, nothing purchased. It reuses earlier listening results and public documentation read today. Emergency recordings are **not approved and not committed**.

## 1. Why it still feels robotic (from our own evidence)
| Evidence | What it says |
|---|---|
| ElevenLabs Alice across 9 languages: naturalness 3.2, warmth 3.2 | The voice is passable, not human |
| Emergency clips: warmth and clarity 1 to 3 | The words themselves are part of it: four sentences, about 130 to 200 characters, read as an announcement |
| Gemini Live (native speech-to-speech): 3.6 / 3.4 over 9 clips | **A native conversational model did not beat our cascade.** Gemini Flash-Lite Sulafat scored 4.2 / 3.9, ElevenLabs 3.2 / 3.2, Sarvam Ritu about 2.2 |
| Every engine tested, any architecture, sits at 3 to 4 | The ceiling so far is not set by cascade versus native |
| Interaction today | Tap to talk, silence, then a whole reply. No listening sounds, no overlap, no patient end-of-speech wait. That alone feels like a machine |
| Voice | Alice is a premade non-Indian-accented voice. Sarvam v4 Ishita (an Indian voice) scored 5.0, but on one clip and only in English-Hindi |

Likely causes, in order of leverage: (1) turn-taking and pacing, (2) written-sounding reply and emergency wording, (3) a non-Indian-accented voice, (4) the engine itself. Only the fourth is what migrating would change.

## 2. Options compared
| | Current cascade, improved | Gemini Live | OpenAI Realtime | ElevenLabs Agents (custom LLM) |
|---|---|---|---|---|
| What it is | Sarvam STT, Gemini text, ElevenLabs TTS (built) | One WebSocket, speech in and out, writes its own reply | Same idea, WebRTC or WebSocket | Hosted voice agent; your server writes each reply |
| Effort | 1 to 1.5 days, incremental | 2+ days: new streaming path, tokens, transcripts, tools | 2+ days, similar | 1 to 2 days, plus a public URL for our server |
| Real cost | Free credits; about 28 credits per reply | Free preview, quotas unknown (Gemini TTS was 10 requests a day) | **Paid only.** $32 in / $64 out per 1M audio tokens, mini $10 / $20; no free tier stated. Not allowed under the zero-spend rule | About 15 free minutes, then $0.08 per minute |
| Telugu, Hindi, Tenglish, Hinglish | Measured by us | Measured: 3.6 / 3.4, mixes English naturally | Not measured; cannot test without paying | Agent languages not documented for Telugu; the agent switches to a multilingual TTS (v2.5) that, by ElevenLabs' own language table, lacks Telugu. Unverified, must be checked in the dashboard |
| Latency | About 0.85 s model + 0.3 s to first audio, plus speech recognition | First audio 1.0 to 2.0 s, median 1.5 s (measured) | Not measured | Not documented |
| Emergency detection first | **Yes**: deterministic check before any generated word | **No**: the model speaks as audio streams; we can only cut it off after our check on the transcript | Same as Gemini Live | **Yes**, if our server writes every reply (it sees each turn before the agent speaks) |
| Validated care actions, memory, caregiver sync | Stay in our server and database | Possible through function calls, but the model decides when to speak and call | Same | In our server, behind the custom endpoint |
| Privacy | Text to providers, no raw audio stored | Raw audio streams to Google | Raw audio streams to OpenAI | Audio to ElevenLabs |
| Main downside | Quality ceiling unproven | Preview, 15-minute sessions, bypasses our safety order | Needs payment | Public URL, can't use a realtime model with a custom LLM, only 15 free minutes |

## 3. What a native model would and would not fix
- It would fix: overlap, interruption, and a faster back-and-forth. Those are real gains.
- It would not fix: voice character (Live was rated lower than our cascade), regional wording, or safety. It would make safety harder, because a speech-to-speech model begins speaking before a deterministic check can finish.
- ElevenLabs Agents keeps safety (our server writes every reply) but adds a public URL and little beyond turn-taking, with Telugu unverified and about 15 free minutes.

## 4. Recommendation: keep the cascade and fix interaction and wording, not the engine
Preserve the working implementation. Do these, cheapest first:
1. **Shorter, spoken emergency and reply wording.** Two short sentences, plain spoken Telugu and Hindi, reviewed by a native speaker, no announcement tone. Re-record only after your review (a few clips, about 150 credits, needs your approval).
2. **Patient turn-taking (the planned V3).** Optional hands-free listening with explicit consent, end-of-speech after a longer silence for older speakers, never cutting them off, tap always available. Playback never counts as the elder's speech.
3. **Listening cues.** A short "hmm" or acknowledgement while the model thinks, labelled as a thinking sound and never as understanding. Start speaking the first sentence while the rest is still generated.
4. **A better-fitting voice.** Ask for the `voices_read` permission and test one or two Indian-accented voices, or Sarvam Ishita for Hindi and Hinglish only. Needs approval, and a free plan may not allow library voices through the API (unconfirmed).
5. **Spoken-style generation.** Replace the long persona prompt with a few original, native-reviewed short Telugu and Hindi examples of casual spoken replies.

## 5. Parked, not rejected
- **ElevenLabs Agents as an optional front-end after Phase 3**, only if a manual check in the dashboard shows Telugu and Hindi work, using about 15 free minutes. It is the only native-style option that keeps our deterministic safety order.
- **Gemini Live as a "casual chat" mode** only if its emergency handling can be made safe, which has not been shown.
- **OpenAI Realtime:** not pursued without approved spending.

## 6. Phase 3 is not blocked
Care memory, medication reports and caregiver sync sit behind the reply contract and the existing database. They do not depend on the voice engine. Phase 3 can start now, with the voice items above running in parallel only when you approve them.

## 7. What I could not verify
No Telugu or Hindi was tested on OpenAI Realtime or ElevenLabs Agents. Latency and quality for those are not measured. OpenAI per-minute cost was not derived from the token prices. Your ratings for the live conversation page are not in yet, so the claim that wording and turn-taking matter more than the engine is a hypothesis from the evidence above, not a result.
