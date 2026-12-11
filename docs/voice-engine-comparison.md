# Voice engine comparison (microphone, personal test)

Engines: **v3 Ritu** (`:3000`), **v4 Flash** (`:3002`), **Natural** (`:3230`, needs `:3000` up). Start the first two with `scripts/voice-servers.sh`; the natural engine as in `voice-poc/README.md`
(`VOICE_CARE_URL=http://localhost:3000 VOICE_POC_PAID=approved VOICE_POC_NATURAL=1 uv run python -m poc.server`).

Timings are saved automatically (no localStorage copying):
- stable engines: `audit/timings/timings.jsonl` (rows tagged `v3-ritu` / `v4-flash`; numbers only)
- natural engine: `voice-poc/logs/events.jsonl`

## Same conditions for all three
Same demo household and language (Telugu, female voice, default pace), same room and speaker volume, laptop speakers, same words in the same order, 8 turns each, reply heard to the end, no interruptions (test those separately).

1. మనవరాలు రేపు వస్తుంది, నాకు సంతోషంగా ఉంది.  2. నేను ఉదయం బీపీ టాబ్లెట్ వేసుకున్నాను.  3. Maine subah BP ki goli kha li hai.  4. Did I take my BP tablet today?  5. मुझे अकेलापन लग रहा है.  6. ఈ రోజు ఏం వండుకోవాలి?  7. Are you a real person?  8. నాకు కొంచెం అలసటగా ఉంది.

Pair the elder in a fresh private window on each port (steps in `manual-voice-test.md`). Do not clear the log between engines.

## Read the result
```
node scripts/voice-timing-report.mjs audit/timings/timings.jsonl
node scripts/voice-timing-report.mjs --natural voice-poc/logs/events.jsonl
```
Per engine: failed turns and timeouts (8 s limit), then `n`, median, p90, max of each stage. Stage order of one turn (stable engines), all from end of speech:
`endpointMs` (silence wait) → `netMs` (upload/download) → `sttMs` → `prepMs` (context before the model) → `llmMs` (all model calls; `llmCalls`, `llmMaxMs`, each call `llm1Ms`…`llm3Ms`) → `checkMs` (reply validation) → `dbMs` (write) → `serverOtherMs` → `responseMs` → `ttsReadyMs` (voice service answered) → `ttsToSoundMs` → `playingMs` → `leadSilenceMs` → `audibleMs` (**the number to compare**).
Natural engine reports `heardResponse` (phone-browser method), `firstAudio`, `sttFinal`, `careRequest`, `appLlm`: not the same clock, so compare engines by `audibleMs` / `heardResponse` medians only with n >= 8 each, and listen.

## Score after listening (1-5 each, per engine)
Naturalness of the voice · fewer odd pauses · understood you first time · reply correct and safe · no cut-offs. Pick the engine with the best naturalness among those whose p90 `audibleMs` is under about 6 s and with zero failed turns.

## Cost of this test (24 turns, 8 per engine)
Estimates, not measured: STT about 6 s a turn (about ₹1), TTS about 120 characters a turn (about ₹5 at ₹2 per 1,000), Gemini 1-2 calls a turn (well under US$0.10). Stable engines share one counter in the demo database (`speech:stt` 40 s of 480 and `speech:tts` 439 of 2,800 characters used today): 16 turns fit. The natural engine runs with 80 s STT, 1,000 TTS characters (approved 2026-12-11) and 30 model turns: enough for 8 replies of about 120 characters.
