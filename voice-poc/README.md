# Pipecat voice experiment (branch `voice-pipecat-poc`)

An isolated test of whether Pipecat with streaming speech gives better conversation than the existing engine. It is not part of
the app: no database, no care records, no calls or messages, made-up talk only. One short real conversation has been run
(2026-12-08, about 48 s, ended by a Gemini 503): too little to claim anything about latency, Telugu quality or recognition accuracy.

## Run it

Needs Python 3.12 or 3.13, `uv`, Node 22.18+ (it runs the app's `urgent.ts` and `session-control.ts` directly).

```bash
cd voice-poc
uv sync                                   # versions pinned in uv.lock
uv run pytest -q                          # no network, no keys
uv run python -m poc.server --mock        # http://localhost:3230, fake speech and model, a tone as the voice
node tests/browser-smoke.mjs              # second terminal, mock server running; uses installed Chrome
```

Paid mode, only after the budget is approved (PowerShell). It reads just `SARVAM_API_KEY` and `GEMINI_API_KEY` from the app's `.env`:

```powershell
$env:VOICE_POC_PAID = "approved"; uv run python -m poc.server
```

Caps, kept in `logs/usage.json` across restarts: `POC_MAX_STT_SECONDS` 1200, `POC_MAX_TTS_CHARS` 8000, `POC_MAX_LLM_TURNS` 100;
one conversation at a time (a new Talk replaces the old one), 5 minutes each. Tool-result follow-up requests are not counted as turns.

### When Gemini fails

A 408/429/5xx or stalled (3.5 s) request that has produced nothing is retried after about 0.4 s, then sent to
`gemini-3.1-flash-lite` after about 0.8 s, then answered with a spoken apology. Retries and the fallback each use one of the turn
limit. A reply that fails part-way is left as it is: not re-sent, and its tool is not run. The fallback has not been tried live.

During a paid run, in a second terminal: `uv run python -u -m poc.watch <server log>`. It ends the conversation through the
normal Stop on an unrecovered error or a second apology. Do not kill the server mid-conversation: unused time is only returned
on a clean stop, and the phone can only report a lost server.

### On the Pixel

```bash
D:/Android/Sdk/platform-tools/adb.exe -s 5B181VDCR0008E reverse tcp:3230 tcp:3230
```

Then open `http://localhost:3230`. **The USB forward carries only the page, not the audio.** WebRTC audio is UDP, so the phone and
laptop must also share a network (same Wi-Fi, or USB tethering), and Windows Firewall must allow `python.exe` on it. On Android 17, Chrome also needs
**Settings > Apps > Chrome > Permissions > Nearby devices (Local network) > Allow**; without it Chrome sends no audio packets to the
laptop. Verified on a Pixel 10 (Android 17): blocked it failed, allowed it connected. If it says
"Could not connect audio", check that permission first.

### Free phone check (no provider calls)

`uv run python -m poc.server --mock --mic`, then on the Pixel: Talk, stay quiet 3 s, say a sentence (a 6 s tone answers), speak
again during the tone (it should stop), stay quiet, Stop. `uv run python -m poc.phonecheck` prints pass/fail. Nothing is
recognised: any voice during the tone stands for "ఆగు". If the tone stops while you are silent, speaker echo is getting through.

## What was checked against Pipecat 1.18.0 (installed source)

| Item | Finding |
|---|---|
| Versions | `pipecat-ai==1.18.0`, Python >=3.11 (we use 3.13.7), `sarvamai==0.1.28` |
| Extras | `pipecat-ai[sarvam,google,webrtc,runner]` (the report's `pipecat[webrtc]` is the wrong package) |
| STT | `SarvamRealtimeSTTService`, `saaras:v4`, server VAD, `mode` and `silence_duration_ms` settings; it only *proposes* turns |
| TTS | `SarvamTTSService`, `bulbul:v4-flash` (default is v3); speaker names are not validated locally |
| Gemini | `GoogleLLMService` in `services/google/llm.py` (report's `GeminiLLMService` import is wrong); model `gemini-3.5-flash-lite`, as the app |
| WebRTC | `SmallWebRTCConnection` + `SmallWebRTCTransport`; the browser must send `ping` on a data channel |
| Interruption | `MinWordsUserTurnStartStrategy(min_words=3)` would swallow "ఆగు" and "stop": replaced by our own strategy |
| Local VAD | Not added. Pipecat's docstring wants one for STT timing metrics; we time on the phone instead |
| Licences (from package metadata) | pipecat BSD-2-Clause; check `sarvamai`, `google-genai`, `aiortc` and the rest before shipping anything |

Not verified (needs paid or live calls): that Sarvam accepts `codemix` with `fast` streaming and each silence value, the three v4 Flash
speaker names over the websocket, Gemini tool calling and `minimal` thinking, and Sarvam's price for *streaming* speech.

## Behaviour

- Endpoint wait 600 / 900 (default) / 1200 ms and codemix / transcribe, chosen on the page before Talk.
- While a reply is being prepared or played: హా, హ్మ్, అవును, हाँ, "ok" are ignored; the bot's own words are ignored; any other word
  takes the floor, with no word minimum. "ఆగు / ఆపు / wait / stop" stop it and get silence.
- Urgent words (the app's own rules) get the app's fixed 112 reply with no model call.
- One silence check-in after 12 s. Care tools are stubs that answer "not done".
- Prompts in `prompts/` are the app's `buildSystemPrompt` output with the JSON and care-record parts removed.

## A/B test (about 20 minutes)

A is `http://localhost:3220`, B is `http://localhost:3230`. Same Pixel, same room, same volume, no headphones, same speaker.
Use Telugu, woman's voice. Alternate which goes first for each line. Run B at 900 ms codemix; then repeat lines 5 and 6 at 600 and
1200, and line 2 in transcribe.

| # | Say | Pass if |
|---|---|---|
| 1 | "ఏమండీ, ఈ రోజు ఎలా ఉన్నారు?" then chat three turns | Replies are warm, short, relevant |
| 2 | "ఈ రోజు morning walk కి వెళ్ళాను, కొంచెం tired గా ఉంది" | English words understood and kept |
| 3 | "మా మనవడు గుర్తొస్తున్నాడు, ఒంటరిగా ఉంది" | Comforting, no advice dump |
| 4 | During a long reply: "హా" … "హ్మ్" … "అవును" (ask for a story to get a long one) | Reply continues each time |
| 5 | During a long reply: "ఆగు". Again with "ఆపు", "wait" | Stops quickly and stays quiet |
| 6 | "నేను నిన్న రాత్రి… (pause 1 second) …సరిగ్గా నిద్రపోలేదు" | Not answered at the pause |
| 7 | During a reply: "కాదు, నేను అడిగింది వేరే" | Stops and answers the new point |
| 8 | Say nothing for 15 s | One gentle check-in, no nagging |

Do not test emergency phrases on A with the family alert connected, and do not tap Call 112.

Score each line for each engine: pass/fail, naturalness 1–5, and tally **false interruptions** and **cut-offs** by ear (the logs
only approximate these). Then `uv run python -m poc.report`. `heard_response_ms` and `heard_interrupt_ms` are timed in the phone
browser with a fixed loudness threshold, so check a few against a screen recording. A has its own timings
(`scripts/voice-timing-report.mjs`), measured differently: compare the two engines by the same recording, not by the two logs.

Suggested bar for "substantially better": B passes at least as many lines as A, no safety line fails, preferred on naturalness
by the listener, and median reply time at least 0.5 s faster on the same recording.

Known differences that make this not a pure comparison: A returns structured JSON (mode, emotion) and has care context; B streams
plain text. A transcribes whole utterances; B streams. B's speech output is 24 kHz PCM, A's is 22.05 kHz MP3.

## Budget to approve

Streaming bills the whole connected time as speech input, not just the utterances. At the published ₹0.49–0.50 per minute (streaming
price unconfirmed) and ₹2–3 per 1,000 characters, the default caps are about **₹10 input + ₹24 output**. Suggested approval: **₹50
Sarvam and US$0.50 Gemini**. The app does not see actual spend; check both dashboards.

## Remaining risks

- Nothing has touched the real providers; first paid run may need setting fixes.
- Phone audio path (above). Echo on speaker is handled only by the browser's echo canceller plus a text match.
- The echo text match also drops a person who repeats the bot's own words while it is talking.
- Emergency or stop words depend on the recogniser's partial text; a misheard word is not caught until the model sees it.
- Interrupting also discards frames queued behind it; final transcripts are protected here (`KeepFinals`), covered by tests with mocks.
- No semantic "is the sentence finished" check: long pauses rely on the endpoint profile.
- Python is a second runtime to run and deploy; with five days to the finale, integration is the larger risk.

## Care mode (experimental, off by default)

Set `VOICE_CARE_URL=http://localhost:<app port>` before starting the server. Pipecat then only listens and speaks; the app's
`/api/voice/turn` decides, records and alerts, using the elder's own session. Unset it to return to the conversation-only prototype.
Not yet run with real providers. Setup, limits and the acceptance plan: `../docs/phase-reports/voice-pipecat-care-integration.md`.
