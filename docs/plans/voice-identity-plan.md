# AVoiceAway voice identity and conversation plan (for approval)

Status: plan only. No code, provider call or migration was done for it. Builds on [voice-quality-plan.md](voice-quality-plan.md). Today is 27 Nov; the deadline is 30 Nov 2026, 11:59 PM IST.

## 0. Constraint that decides scope
Phases 3 to 8 are still unbuilt, and the primary demo is medication reporting with caregiver sync. About three days remain. The voice work below is therefore split into **Must**, **Should** and **Later**. Only Must is recommended before Phase 3 starts; the rest competes with the care features for the same hours.

## 1. Recommended engine and speaker
**Gemini Flash-Lite TTS (`gemini-3.8-flash-lite-tts`), voice Sulafat, for every language.**

Why this and not the highest score:
- Ishita's 5.0 is one clip. Ishita is an English-Hindi persona (`ishita_enhi_companion`); Sarvam v4-flash has no Ishita for Telugu (only Kavitha 2.2 and Pooja 1.4, both poor). Choosing Ishita means a different voice for Telugu, which breaks the one-identity rule.
- Sulafat scored 4.2 naturalness and 3.9 warmth over 9 clips on Flash-Lite, with no mispronunciation reported. Gemini voices are not tied to a language, so one named voice can speak Telugu, Hindi and English.
- Gemini Live (3.6/3.4) is rejected: lower scores, and it would bypass the deterministic emergency check and transcript handling.
- Vindemiatrix (4.2/3.8, 5 clips) runs on the Flash model, which allows only 10 requests per day. Not sustainable.

Sarvam stays as the speech recognition provider (verified on Telugu, Hindi, English, Tenglish, Hinglish) and as an explicit, labelled alternative voice, never an automatic substitute.

## 2. Evidence of identity consistency: not yet enough
Today's evidence: one voice name, rated per clip, never rated per language. That is not proof that the voice sounds like the same person in Telugu and Hindi. A focused test is needed before committing: **8 Flash-Lite clips** (same Sulafat, same style note): Telugu x3, Hindi x2, English x1, Tenglish x1, one emergency line. You answer one question: "Is this the same person?" plus pronunciation notes. If it fails, the closest viable fallback is Sulafat for languages where it passes and an honest "voice not available in this language yet" for the rest.

## 3. Free-tier sustainability
| Fact | Status |
|---|---|
| Flash TTS: 10 requests/day/model | Measured (HTTP 429 after 13 clips) |
| Flash-Lite TTS daily limit | **Unknown.** 9 clips passed, no 429 seen. Must read the quota from the response/docs before relying on it |
| Latency | 5.3 s for a two-sentence clip, unary. Streaming and short-sentence time **not measured** |
| Cost | Free tier only. No billing is enabled or needed |

Mitigations, all within quota rules:
- **Fixed-phrase cache.** Emergency lines, greetings, short acknowledgements and "I could not hear you" are generated once per language and stored as audio files in the repo (synthetic output, small). Emergency guidance then speaks in AVoiceAway's own voice with no key, no quota and no network.
- **Sentence chunking.** Synthesize and play the first short sentence while the rest is generated. Replies are one or two short sentences already.
- **Quota guard.** Count requests per day in the database; when near the limit, show text with a plain "voice is resting" note. No silent switch to a different voice. Emergency and cached phrases are unaffected.
- A step V0 measures streaming support, short-sentence latency and the Flash-Lite quota before any code is written (about 6 requests).

Honest risk: if Flash-Lite quota is low or latency stays near 5 s, the live demo voice may be too slow. Then the closest viable solution is Sarvam Ishita for Hindi/English and Hinglish only, with the Telugu limitation stated openly. That is the user's call.

## 4. Conversation intelligence (no automated judging loop)
- **Reply contract.** The model returns `{mode, emotion, text}` (Gemini structured output; Claude via prompt). `mode`: `listen` (short acknowledgement, no question), `continue`, `ask` (one gentle question), `comfort`. Code enforces: no question if the previous AVoiceAway reply ended in one; name never after the first turn; no restating the elder's sentence.
- **Persona v2** in `prompt.ts`: a kind younger friend, natural code-mixing, uneven sentence length, fragments allowed, "hmm" and gentle laughter only when the mood fits, never during pain or distress, honest about being AI, no family impersonation, nudges toward real people rather than dependence.
- **Style evidence.** AI4Bharat IndicVoices and IndicCMix are the references. Their licences must be confirmed before use; the plan uses them only to write short **original** style notes and examples, not copying or redistributing data. A small sample read, not a research loop.
- **Regional naturalness.** Add original few-shot lines per language such as "Nenu morning BP tablet veskuna" answered in colloquial Telugu. Native review is required before these are claimed good.
- **Tests (no live LLM judge):** multi-turn stub tests for the mode rules, question-rate guard, no laughter after distress words, name rule, and truthful medication wording.

## 5. Expressive speech and interaction
- **Speech renderer** (`src/server/voice/speech.ts`): maps `emotion` to a Gemini style annotation (cheerful, soft and slow, calm and steady, relaxed) and inserts only the documented tags `<short pause>`, `<laugh>`, `<sigh>`. Laughter allowed only for `joy` and only when the urgent and distress detectors are silent. Tags are stripped from stored and displayed text. Sarvam path: pace and punctuation only (no SSML, no emotion tags exist).
- **Hands-free mode (Should).** Off by default. Turning it on asks explicitly, shows a persistent "listening" indicator, and is remembered per device only after consent. End of speech by an energy voice detector with a short silence window (about 1.2 s), with the tap button always available. Half-duplex: the mic ignores input while AVoiceAway speaks, so playback is never heard as the elder. Tap-to-interrupt first; voice barge-in uses browser echo cancellation and a sustained-level threshold, marked experimental.
- **Measure what matters:** performance marks for end of speech to first audible sound, shown in a small debug line and in the report.

## 6. Language scope (revised 28 Nov 2026)
Round 2 targets Telugu, Hindi, Tenglish and Hinglish, with English as secondary and unchanged. Other languages are not validated in Round 2 and spend no time or credits; they are finale roadmap items. The full matrix is in [`../language-matrix.md`](../language-matrix.md). The earlier idea of testing Marathi, Bengali, Tamil and Odia is withdrawn.

## 7. Emergency wording and dialer
- Same deterministic detector and no model call; only the wording and voice improve. Example English: "I'm right here with you. This sounds serious, so please call 112 now. The red button on your screen will start the call. If anyone is near, call out to them to stay with you." Telugu and Hindi equivalents need native review. It still says AVoiceAway cannot call anyone.
- **Dialer.** Browsers do not let a page dial without a tap. The red button is a `tel:112` link; on emergency the panel enlarges it and spoken guidance says "tap the red button". Voice cannot place the call. No text ever says a call was made.
- Emergency audio comes from the cached clips (section 3), so it works with no key and under quota.

## 8. Safety preservation
Unchanged: deterministic urgent detector first, keyless typed emergencies, rate-limit exemption, 112 link in every error, no care tools in the voice path, truthful medication semantics, household isolation, consent, synthetic data, secrets server-side. Gemini free tier may use content to improve Google products: **synthetic health data only**, stated in the README and on the demo screen.

## 9. Files that change (after approval)
| File | Change |
|---|---|
| `src/server/providers/gemini-tts.ts` (new) | Interactions-API TTS adapter, `stream()` if V0 shows it works |
| `src/server/providers/index.ts`, `types.ts` | register `GEMINI_TTS_*`, voice id persisted in config, no silent fallback |
| `src/server/voice/speech.ts` (new) | emotion to style and tags, tag stripping, distress guard |
| `src/server/voice/prompt.ts`, `reply-shape.ts`, `turn.ts` | persona v2, `{mode, emotion, text}` contract, question-rate guard |
| `src/server/voice/urgent.ts` | warmer fixed wording |
| `assets/voice/cache/*.wav` + `scripts/voice-cache.mjs` (new) | one-off generation of fixed phrases |
| `src/app/api/voice/tts/route.ts` | cache first, quota guard, clear "voice resting" response |
| `src/app/elder/voice-panel.tsx`, `src/lib/vad.ts` (new) | hands-free consent, endpointing, half-duplex, latency marks |
| `docker-compose.yml`, `.env.example`, `README.md` | pass new env vars (verify; compose may not pass the TTS vars today) |
| `docs/language-matrix.md`, `docs/wispr-flow-usage.md` (new), `ROADMAP.md` | matrix; Wispr usage; priorities |
| `tests/unit/*`, `tests/integration/voice-turn.test.ts`, `tests/e2e/voice-ui.spec.ts` | new rules, cache, hands-free consent |

No new dependency is planned; the voice detector is plain Web Audio.

## 10. Human validation
1. **Identity test** (section 2): 8 clips, 10 minutes.
2. **Live mic session** on the running app: you, 15 minutes, unseen topics (family, festival, a sad day, a joke, a mild headache, BP tablet, chest pain). Ask a Telugu or Hindi speaker to join for pronunciation and naturalness.
3. Score 1 to 5: naturalness, warmth, same-person, pronunciation, code-mixing, conversation, memory, emotion, interruption, latency, emergency clarity. Latency is the logged end-of-speech to first sound, not the provider time.
4. Targets: 4.5 or higher on naturalness, warmth, conversation; no critical safety failure. These are targets, not results. If missed, the report says so and the demo narrows to the languages that passed.

## 11. Effort
| Step | Work | Estimate |
|---|---|---|
| V0 | measure Flash-Lite streaming, short latency, quota; 8-clip identity test | 0.5 day incl. your listening |
| V1 (Must) | Gemini TTS adapter, persisted voice, cache, quota guard, emergency wording | 1 day |
| V2 (Must) | persona v2, reply contract, speech renderer, tests | 1 day |
| V3 (Should) | hands-free, endpointing, half-duplex, latency marks | 1 to 1.5 days |
| V4 | human validation and report | 0.5 day |

Must total is about 2.5 days with V0, which leaves under half a day for Phases 3 to 8 unless the plan is trimmed. **Recommendation:** do V0 and V1 now, a light V2 (persona and contract, no big tests), skip V3 for the submission unless Phase 3 and 4 finish early, and keep the demo to Telugu, Hindi, English and code-mixed speech. AVoiceAway Memory, Care Digest, SOS, Connect and Vision stay in the roadmap with SOS and Digest ahead of Connect and Vision.

## 12. Wispr Flow
Document only what is true: the founder dictated AVoiceAway's multilingual conversational strategy into ChatGPT using Wispr Flow during Round 2. AVoiceAway has no runtime Wispr Flow integration, and nothing earlier is claimed. Future use is logged in `docs/wispr-flow-usage.md` as it happens.

## 13. Risks
| Risk | Response |
|---|---|
| Flash-Lite quota or latency unusable | V0 measures first; fallback is Ishita for Hindi/English only, stated openly |
| Voice not the same person across languages | identity test before building; narrow languages |
| Time: voice work crowds out Phase 3 and 4 | Must/Should/Later split above; you decide the cut |
| Free tier trains on content | synthetic data only |
| Telugu and Hindi wording not native-reviewed | listed as unvalidated; never called fully supported |
| Hands-free echo and privacy | off by default, explicit consent, indicator, half-duplex |

## 14. Approvals needed
1. Gemini Flash-Lite Sulafat as the single voice, subject to V0 and the identity test.
2. V0 (about 6 to 14 free-tier requests).
3. Scope: V1 and V2 only, or add V3.
4. Committed cached emergency audio in the repo.

## 15. Decision 28 Nov: ElevenLabs "Voice C" (Alice, premade) as AVoiceAway's single voice
Chosen after the second listening round. It replaces the Gemini Sulafat recommendation in sections 1 to 3 and 14. Ratings for Voice C: identity set naturalness 3.2, warmth 3.2 (Telugu 4, Hinglish 4); the soft "sad" line scored 5/5; emergency and lonely lines were marked wrong or odd in pronunciation; happy 3/2, acknowledgment 2/2. The same-person question was never answered, and no engine reached the 4.5 target. Nothing here is built yet.

### Credit reality (the main risk)
- The key is capped at 3,000 credits and 1,777 are spent (ledger). About **1,220 remain on this key**; the account has more, but the key cap binds.
- Conversational model: 0.5 credit per character, about 28 credits for a 55-character reply, so the remaining key budget is about 40 live replies before any cache.
- Pre-rendering fixed phrases (emergency in Telugu, Hindi, English, plus greetings and acknowledgments) costs about 400 credits once.
- A realistic demo and testing need about 3,000 further credits. **Raise the key's credit limit in the ElevenLabs dashboard (still free credits, no billing)**, or the live voice will run out during testing.

### Build (V1 and V2 combined, after approval)
| Step | Work |
|---|---|
| 1 | `src/server/providers/elevenlabs.ts`: `TtsProvider` with `stream()`, MP3 streaming, model `eleven_v3_conversational`, voice id and model from env (`ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL`), reads `character-cost`; `index.ts` selects it; `docker-compose.yml` and `.env.example` pass the variables; keyless start unchanged |
| 2 | Credit guard: a counter in the existing rate-limit table, daily and total caps; at the cap the elder sees text plus "voice is resting". Never a switch to a different voice |
| 3 | Fixed-phrase cache: `scripts/voice-cache.mjs` renders emergency, greeting and acknowledgment lines once into `assets/voice/cache/`; the TTS route serves a cached file first, so emergency speech needs no key and no credits |
| 4 | Pronunciation fixes: test 2 to 3 Telugu emergency wordings (for example spelling "112" as words) and a lonely-line rewrite, about 250 credits, listened to by you before they are fixed |
| 5 | Speech renderer: emotion to the tested tags (`[softly]` worked, `[sighs]`, `[laughs]`), laughter only for joy and never near distress; tags stripped from stored and shown text |
| 6 | Persona v2 and the reply `{mode, emotion, text}` contract, question-rate guard, original Telugu, Hindi, Tenglish and Hinglish examples |
| 7 | Tests: stubbed adapter, cache hit, credit-guard refusal, tag stripping, emergency path with no key; existing 201 unit, 61 integration and 12 browser tests must still pass |

Sarvam stays for speech recognition. Sarvam TTS stays in the code as an explicit setting, not an automatic fallback. Hands-free mode (V3) stays out of scope.

### Honest limits
- Alice is a premade voice, not Indian-accented. The identity test is unanswered, so "one consistent voice across languages" is unproven until you confirm it.
- ElevenLabs processes the text sent for speech. Synthetic data only.
- Estimated effort: about 1 day for the build, plus your listening on the pronunciation fixes. Two days remain before the deadline and Phases 3 to 8 are unbuilt, so Phase 3 care features still need to start immediately after.
