# Pipecat care mode: integration report (2026-12-08)

Experimental, off by default, **not yet run with real speech or a real model**. The existing engine is still the default.

## What was built

With `VOICE_CARE_URL=http://localhost:<port>`, Pipecat only listens and speaks. Every turn goes to the app's `POST /api/voice/turn` with
`{ text, spoken: true }` and the elder's own session cookie. Pipecat's model and stub tools are not created, so Gemini is called by the app only.

| Area | Behaviour |
|---|---|
| Suspected emergency | `spoken: true` gets the same check as audio, is never rate limited, and needs no AI key |
| Urgent words | Fixed 112 line at once, then the app raises the alert. If that cannot be confirmed, it says so. Pipecat never says family was told |
| Retries | One retry with the same idempotency key; refusals (401, 403, 429) are not retried |
| Split sentences | Words are held until 0.5 s of quiet after the last transcript, then sent as one |
| Interrupted question | Next turn is sent with `x-reply-unheard`; "yes" re-asks instead of recording |
| Speaking while the app works | The late reply is not played and counts as unheard |
| "ఆగు" before words are sent | They are discarded |
| Voice, pace, language | Read from the app at Talk; spoken changes apply at once. Style and address are applied by the app's own prompt |
| Check-ins | A waiting one is spoken at Talk and marked shown |
| Page | Added a Call 112 link: the fixed guidance tells people to press it |

App changes are additive: `spoken` in `turn.ts` and the route, and a `speech` field (numbers as words) in the response.

## Tests (mock speech and model; no paid calls, calls or SMS)

| Suite | Result |
|---|---|
| Prototype `uv run pytest -q` | 95 passed |
| App unit `npx vitest run` | 846 passed |
| App integration | 426 passed, 2 skipped (the bridge tests) |
| Bridge `PIPECAT_BRIDGE=1 npm run test:integration -- pipecat` | 2 passed |
| `tsc --noEmit`; eslint | clean; 0 errors, 2 warnings in untouched files |
| Browser smoke, default mode | passed |

The bridge runs the real Python pipeline against the real routes, care engine and test database: medicine recorded only after a heard
"yes", memory kept, interrupted memory question not saved, pace changed, one alert for a repeated emergency, family dashboard updated,
other household unchanged, no notification after consent is withdrawn.

Not covered end to end: natural conversation quality, spoken sharing consent (existing app tests only), a due check-in against the real
scheduler, caregiver screen in a browser, real Sarvam voice switching (the male Telugu voice is a different model).

## Latency

Measured with doubles: app engine and database take 55–145 ms per turn. That excludes the model.

Instrumented per turn: `stt_final` (endpoint wait plus recognition; the 900 ms wait is a fixed setting), `grace`, `care_request`
(app round trip) with `app_llm_ms`, TTS first byte, `first_audio`, and `heard_response_ms` on the phone. `uv run python -m poc.report` prints them.

**Projection, not a measurement:** the second paid test had a 3.26 s median. Care mode adds the 0.5 s grace and waits for a whole reply
(an earlier test measured Gemini at a median 0.85 s, with a smaller prompt) instead of streaming, so expect about 3.5 to 4.5 s.

**Streaming:** not safe now. The app reads the model's structured reply, then may replace its words with a deterministic care sentence.
Speaking tokens early could voice a claim the app is about to reject. Left as is.

## Open risks

- **Slow model:** now bounded, with a waiting phrase: see `voice-pipecat-acceptance.md`. No fallback model in care mode.
- A "yes" in a pause *between two sentences* of a reply could count the question as heard.
- Urgent and stop words depend on the recogniser; a misheard word is caught only by the app's suspected-emergency rules.
- `logs/events*.jsonl` and `/api/status` contain what was said. Local only, ignored by Git, synthetic data only.
- The session cookie passes through the local Python process (memory only, never logged; app address restricted to localhost).
- Voice names are copied from the app's defaults; a custom `SARVAM_TTS_PROFILES` is not followed.
- Cookies are shared by all `localhost` ports: signing in to the test app **replaces the session used by 3000 and 3220** in that browser. Use an Incognito window.

## Acceptance plan, go/no-go and rollback

Replaced by `voice-pipecat-acceptance.md`. The earlier setup here was wrong: it would have loaded the real Twilio values from `.env`,
and its database command would have been refused.
