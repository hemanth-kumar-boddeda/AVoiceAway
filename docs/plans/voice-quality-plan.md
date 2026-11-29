# AVoiceAway voice-quality and companion plan (for approval)

**Status:** plan only. No product code has changed for this plan; the only new code is a listening-test script (`scripts/voice-lab.mjs`). **Phase 2 is NOT complete.** Nothing here migrates the architecture or starts Phase 3.

## 1. Where we are
| Aspect | Validation 1 | Validation 2 | Target |
|---|---|---|---|
| Voice naturalness | 2 | **2** | 4+ |
| Telugu pronunciation | 4 | 4 | 4+ |
| Tenglish understanding | 4 | **3** | 4+ |
| Conversational intelligence | 3 | 3 | 4+ |
| Response speed | 3 | **4** | 4 |
| Emotional intelligence | n/a | **3** | 4 |
| Emergency communication | n/a | **3** | 4 |

Reading: speed improved (streaming worked). **Naturalness did not move** after switching to Ritu, a better prompt and streaming. That points at the voice engine and at how text becomes speech, not at wording alone. We cannot yet separate the causes, which is why the first step is a blind listening test, not another prompt round.

## 2. Hypotheses, in the order I would test them
1. **Engine prosody.** Sarvam `bulbul:v3` speaks flatly in conversation; neither it nor v4-flash exposes SSML (v4-flash docs: no SSML; rhythm only from punctuation, chunking and `pace`). Test: other engines on identical lines.
2. **Text written for reading, not speaking.** Few natural backchannels, uniform sentence rhythm, no deliberate pauses or lightness.
3. **Interaction model.** Tap, wait, listen. No barge-in, no overlap, no sign of life while thinking. That alone reads as "chatbot".
4. **Tenglish.** Speech-to-text writes English words in Telugu script; the reply is generated from that. Pronunciation of mixed words differs by engine.
5. **Emotional intelligence.** A text-only pipeline never hears tone (sighing, a tired voice). Only a speech-native model can.
6. **Emergency copy.** Fixed, correct, but long and stiff, spoken only once, and it depends on a network round trip to text-to-speech.

## 3. Candidates (facts verified from Google and Sarvam docs, and from this key's model list, on 2026-11-27)
| | Sarvam v3 Ritu (baseline) | Sarvam v4-flash | Gemini TTS | Gemini Live native audio |
|---|---|---|---|---|
| What it is | Text to speech | Text to speech (200+ personas) | Text to speech, style-controlled | Speech to speech, one model |
| IDs | `bulbul:v3` | `bulbul:v4-flash` | `gemini-3.8-flash-tts`, `gemini-3.8-flash-lite-tts` | `gemini-3.8-live`, `gemini-3.8-live-extended-thinking`, `gemini-3.1-flash-live-preview`, `gemini-2.5-flash-native-audio-preview-12-2025` |
| Expressive control | `pace`, `pitch`, `temperature`; punctuation only | same; personas named `conversation`, `companion`, etc. | A free-text **style** per request, plus inline tags `<laugh>`, `<sigh>`, `<short pause>`, `<long pause>` | Model decides; persona via system prompt; **affective dialog only on the 2.5 native-audio model** |
| Telugu / Hindi | Yes | Telugu: only 2 female conversation personas (Kavitha, Pooja), **no Ritu**. Hindi and English: many | Docs list Telugu and Hindi for both models; **code-mixed not mentioned** | Docs: 99 languages incl. Telugu and Hindi, language auto-selected |
| Streaming | HTTP stream, first byte about 0.25 s (measured) | same | Documented (`stream: true`) | Native, bidirectional |
| Turn-taking | none | none | none | Voice activity detection, barge-in, proactive audio (always on in 3.8) |
| Limits | 2,500 chars REST | same | not documented on the fetched page | Audio sessions 15 minutes; 128k context; **preview** |
| Fits today's architecture | Yes (current) | Yes (config only; built) | Yes (a second `TtsProvider`) | **No.** Needs a browser WebSocket client and audio capture/playback code, and short-lived tokens; see below |
| Unverified | warmth, "112" | warmth, Telugu persona quality | warmth, Telugu quality, free-tier limits, gender of voices | warmth, free-tier limits, safety behaviour |

**Gemini Live is a different product, not a voice swap.** It would replace speech recognition, the model and speech synthesis with one real-time model. That gives the most human feel (it hears tone, overlaps, can be interrupted) but:
- It bypasses our deterministic emergency check, which runs on text before any model. A client-side interceptor on the live input transcript would be needed, and it cannot un-say words already streaming.
- A Next.js serverless route cannot hold a WebSocket. The documented route for browsers is **short-lived tokens** minted by our server, with the browser connecting directly; that keeps deployment simple but is new code (audio worklet at 16 kHz in, 24 kHz out, barge-in handling).
- It is preview, time-limited (15 min audio sessions) and its free-tier limits are unpublished.
- The model writes its own reply, so our persona rules, one-question limit and name policy must be re-checked on it.

**Recommendation:** keep the current cascade (speech to text, model, text to speech) as the safety-critical path. Use the listening test to pick the best text-to-speech engine. Treat Live as an optional, later "relaxed chat" mode only if it is decisively better in the test, and only with explicit approval of the architecture change.

### 3a. What the lab measured (2026-11-27, real calls with the existing keys; no human has listened yet)
**58 clips are ready to listen to**, in `voice-audition/lab/index.html` (blind page). Timings are API round trips from this machine.

| Engine | Clips | Median time to speech | Findings |
|---|---|---|---|
| Sarvam v3 Ritu (baseline) | 9 of 9 | **1.1 s** whole clip (first byte about 0.25 s streaming) | works for Telugu, Hindi and Hinglish text |
| Sarvam v4-flash (Kavitha, Pooja, Ritu Hindi, Roopa, Ishita code-mixed) | 18 of 18 | 0.9 to 1.2 s | all persona names valid; not faster than v3 |
| Gemini TTS `gemini-3.8-flash-lite-tts` (Sulafat) | 9 of 9 | **5.3 s** unary | works with the documented style annotation and `<laugh>` / `<short pause>` tags; about 5x slower than Sarvam unless streaming (not measured) |
| Gemini TTS `gemini-3.8-flash-tts` (Sulafat, Vindemiatrix, Achernar) | 13 of 27 | **5.5 s** unary | **free tier allows only 10 requests per day per model**; the run hit HTTP 429 after 13 clips |
| Gemini Live `gemini-3.8-live` | 9 of 9 | **first audio 1.0 to 2.0 s** (median 1.5 s) | works over WebSocket; writes its own reply, mixes English naturally in Telugu ("ఫీల్ అవ్వడం"); told the person to press Call 112 for both emergency lines without any rule forcing it |

Practical consequences, from facts above:
- **Gemini TTS on the free tier is only usable for listening tests, not for the product**: one request per spoken reply against 10 per day. A paid tier or another provider would be needed (cost not researched here), and 5 s per reply must be fixed by streaming before it could meet the speed bar.
- **Gemini Live's setup differs from its docs example**: `responseModalities` must sit inside `generationConfig` (the docs page showed it directly under `setup` and the server rejects that). Its free-tier limits are still unknown.
- **Sarvam stays the only candidate that is fast and unconstrained today**, so whether the quality gap closes depends on the human listening test, not on engineering.

## 4. Recommended voice-candidate test (human, blind, small)
`node scripts/voice-lab.mjs` generates identical situations in every candidate and writes a **blind A/B page** (`voice-audition/lab/index.html`): labels are shuffled, names hidden until Reveal.
- **Situations (9):** Telugu headache sympathy, Telugu loneliness, Tenglish medicine acknowledgement, Telugu light laughter, Hindi headache, Hindi laughter, Hinglish medicine, and the two emergency lines (fixed wording; only the voice may change).
- **Listeners:** you plus at least two other fluent Telugu speakers, ideally one older adult. Same phone, speaker, normal volume.
- **Scores (1 to 5):** naturalness, warmth; tick "mispronounced" for any wrong word, especially English words inside Telugu and "112".
- **Decision rule (proposed):** pick an engine only if mean naturalness is at least 4, mean warmth at least 4, no systematic mispronunciation, "112" understood by every listener, first audio under about 1 s in the real pipeline, and it costs nothing beyond current quotas. If nothing reaches 4, say so and keep the best, rather than shipping a weak choice.
- **Not measured by machines:** warmth and naturalness. The lab only records timings and pause structure.

## 5. AVoiceAway's female personality (design, to be implemented after approval)
**Identity.** AVoiceAway is an AI companion with a female voice, honest if asked, never claims to be human or to have a family or body. Warm, respectful, a little playful; the register of a kind younger friend visiting, not a nurse or a call-centre agent.

**Conversation moves (patterns, not scripted lines):**
- *Backchannels:* short natural acknowledgements in the person's language (for example అవునా, అయ్యో, ఓహో, अच्छा, अरे, "oh"), varied, never the same twice running, never artificial filler such as "umm".
- *Contextual empathy:* react to the feeling first, then one follow-up question that builds on what was just said or said earlier ("your granddaughter is coming tomorrow, shall we think what she would like?").
- *Memory callbacks:* refer back to things from this conversation naturally (from stored turns, not invented).
- *Silence is allowed:* not every reply asks a question.
- *Name:* given to the model on the first turn only (already implemented).
- *Medical talk:* acknowledge, ask one caring question, no automatic referrals; persistent or worsening symptoms get a gentle "worth mentioning to your doctor"; urgent ones go to the fixed 112 path.

**Pacing and pauses.** Default pace 1.0. Slightly slower and softer for sympathy and for emergencies (calm, not frightened); brighter for good news. Gemini TTS: a per-line `style` string and `<short pause>`. Sarvam: punctuation, commas and `pace` (the docs warn that "…" can sound choppy).

**Laughter.** Only in response to the person's own humour or a happy story; never near symptoms or distress, never in emergencies, at most once per conversation. Gemini TTS can use `<laugh>`; Sarvam can only say "హహ" or "हा हा" as text.

**Turn-taking (interaction).** Today: tap to talk, tap to send. Plan, in order: (1) automatic end-of-speech detection in the browser (about 1.2 s of silence) so she answers without a second tap; (2) stop speaking the moment the person starts talking (barge-in); (3) a soft thinking sound instead of spoken filler; (4) only later, true overlap via a live model.

**How the model's text reaches the voice.** The model writes plain text. A small deterministic renderer may add pauses and, only where the engine supports it and rules allow, one laugh tag from an allow-list. The model never emits free-form tags, and emergency text never contains laughter.

**Avoid (already in the prompt, and to be checked in listening):** repeated names, mechanical question-after-question, formal translated phrasing, unnecessary referrals, false reassurance, claims of saving or calling.

## 6. Emergency interaction
Keep: the deterministic detector, fixed wording, "AVoiceAway cannot call anyone", no claim that anything succeeded.

Improve:
1. **Instant, offline-safe audio.** Pre-render the emergency sentences per language once (at deploy, using the chosen voice) and play the cached file, so guidance starts at once and still works if text-to-speech or the network is down. Fallback: the browser's built-in speech synthesis.
2. **Shorter and calmer.** Open with the single action ("Press the red 112 button now"), then one comforting line ("I'm right here"), then "I can't call anyone for you". Native-speaker review of Telugu and Hindi before release.
3. **Emergency screen.** Full-screen mode with one very large Call 112 button, high contrast, screen kept awake, a vibration pulse, and the instruction repeated at most three times (about 15 s apart) until dismissed. A small, confirmed "I'm okay now" dismiss.
4. **Dialer access, honestly.** A web page cannot place or auto-dial a call. A `tel:112` link opens the phone's dialer, but only from a **tap** (browser user activation); a spoken command cannot trigger it. So "voice-assisted" means: voice tells her to tap, and the whole lower half of the screen is the button. True hands-free dialing needs the future native Android app (which can open the dialer with a call intent). The app must never say or show "calling", and cannot know whether the call was made.
5. **Rate limits and outages.** Already handled: typed emergencies skip limits and need no model key; spoken ones use a separate allowance.

## 7. AVoiceAway Care Digest (new; added to the roadmap)
A consent-based family summary generated from the database, never from model memory.
- **Contents (only these):** medication reports (always labelled self-reported); meaningful wellness changes (computed by rules, for example "mentioned feeling tired on 3 of the last 5 days"); reported resting preferences (what she said she wants, such as "prefers quiet this afternoon"); urgent events (what guidance AVoiceAway gave and when; with real alert states and acknowledgements once Phase 5 exists; never "help is on the way" unless confirmed).
- **Not included by default:** conversations, transcripts, or audio. A specific moment is shared only if the elder asks ("tell my son about this").
- **Consent:** per category, given and withdrawn by the elder, with a plain preview of exactly what family will see. Caregiver views check consent on every request (already the pattern for care records).
- **Generation:** deterministic templates first. Any model phrasing later must take structured facts as input and be rejected if it adds anything not in them.
- **Honesty:** no inference about adherence. "No report" is shown as "no report", never "missed".
- **Retention:** digest records keep ids and counts for 30 days; no raw audio.
- **Placement:** Phase 3 stores the facts (including resting preference) and builds the digest query and templates, with tests. Phase 4 adds the caregiver Digest view, category consent and live sync. Phase 5 adds urgent items with real alert states and caregiver acknowledgement, and scheduled daily delivery (which needs a scheduler; documented limitation).

## 8. AVoiceAway Vision (optional): feasibility
- **Feasible.** A single photo can be sent inline with a question to a multimodal Gemini model (supported formats PNG, JPEG, WebP, HEIC; whole request up to 20 MB, so downscale to about 1,024 px first). Works with the current key. About one day of work once the core is solid.
- **Design:** an explicit "Show AVoiceAway" button; one tap opens the camera; one capture; a clear preview with "Send" or "Cancel"; nothing is stored by default; no continuous capture, no automatic activation; the image is never sent without that tap.
- **Allowed output:** neutral description of what is visibly there, plus help forming the words to tell family or a doctor, shared only if the elder agrees.
- **Forbidden output:** diagnosing an injury or condition, saying someone is "fine", "safe" or "not serious", triage, or advice on treatment. Enforced by a strict prompt, a fixed closing line ("I can only describe what I can see; I can't tell if it's serious"), and a check that rejects replies containing safety declarations.
- **Emergencies come first:** if the person's words match the urgent detector, the 112 guidance plays immediately and the camera flow is not offered first. No step may delay it.
- **Privacy:** Google's free tier may use submitted content to improve its products, so images must be **synthetic only** until a paid tier or other provider is chosen. Bystanders and screen content are risks; never store or log images.
- **Risks:** the model can misdescribe; elders with poor eyesight may frame badly; people may treat the description as reassurance. Mitigations above. **Recommendation:** after the core phases, as a demo extra.

## 9. Roadmap changes
See `ROADMAP.md`: Phase 2 reopened with a voice-quality workstream; Care Digest added to Phases 3, 4 and 5; real alert states and caregiver acknowledgement remain in Phase 5; Vision listed as optional.

## 10. Implementation plan (after approval; each step is small and testable)
| Step | Work | Done when |
|---|---|---|
| V0 | Run the blind test (section 4) with at least three listeners | Ratings recorded; engine chosen or "none good enough" |
| V1 | If a Gemini voice wins: a `gemini-tts` `TtsProvider` (style, allow-listed tags, streaming), selectable by environment, v3 unchanged | Unit tests with stubbed fetch; live check; keyless Docker unchanged |
| V2 | Speech renderer (pauses, optional laugh tag allow-list) and persona prompt tuned to the winner | Tests that tags are only from the allow-list and never in emergencies |
| V3 | Emergency mode: cached audio, calmer wording, full-screen button, repeat cap | Browser tests; works with the provider disabled; native-speaker review of wording |
| V4 | Auto end-of-speech detection and barge-in in the browser | Browser tests with the fake microphone; manual check |
| V5 | Human re-validation (same seven scores) | Scores at target, or an honest gap list |
| Digest/Vision | As in sections 7 and 8, in their phases | Their own acceptance criteria |

**Needs your explicit approval before any work:** choosing or adding a text-to-speech provider as default; any change to the pipeline shape (Gemini Live); the emergency screen; the Digest and Vision scope.

## 11. Risks
| Risk | Mitigation |
|---|---|
| No candidate is natural enough | Say so; keep Ritu; reduce expectations in the demo; narrow to the best two languages |
| Gemini free tier throttles or retains data | Synthetic data only; paced calls; paid tier or Sarvam fallback before real use |
| Expressive tags used badly (laughing at pain) | Allow-list, rules, never in emergencies, listening review |
| Live bypasses deterministic safety | Do not use for emergencies; keep cascade as default; interceptor if ever adopted |
| Tenglish pronunciation | Include in the blind test; keep English words in English letters |
| Over-engineering before the deadline (30 Nov) | Steps V0 to V3 only; digest and vision are optional extras |
