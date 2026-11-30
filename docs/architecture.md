# AVoiceAway architecture

Scope and safety rules are summarised in the README (Privacy and emergency limits). This file describes what is built and how it behaves.

## Shape
- **One app, one database.** A Next.js 15 App Router app (TypeScript, Tailwind 4) on the Node runtime, with PostgreSQL 17.
- **No extra services.** There are no microservices, queues, Redis or websocket servers.
- **Server modules** live in `src/server/`. Route handlers in `src/app/api/` are thin wrappers built with `route()` from `src/server/http.ts`. That wrapper runs a same-origin check on mutations, maps errors, and never leaks internal error details.
- **Database access:** Drizzle ORM with postgres.js. The schema is `src/server/db/schema.ts`. SQL migrations live in `drizzle/` and are applied by `scripts/migrate.mjs`, a plain JS script that also runs inside the production container.

## Versions (pinned exactly in `package.json`, locked in `package-lock.json`)
| Component | Version |
|---|---|
| next | 15.5.29 |
| react / react-dom | 19.1.10 |
| drizzle-orm | 0.45.4 |
| drizzle-kit | 0.31.11 |
| postgres | 4.1.1 |
| zod | 4.6.7 |
| typescript | 5.9.3 |
| tailwindcss | 4.3.5 |
| vitest | 5.1.2 |
| @playwright/test | 1.65.1 |
| Node | 24 (Docker `node:24-alpine`; `engines >=22.12`) |
| Postgres | 17 (`postgres:17-alpine`) |

TypeScript 7 was deliberately not used, because Next 15 tooling targets TS 5.

## Data model
| Table | Purpose |
|---|---|
| `households` | `is_synthetic_demo` and `expires_at`. Demo households expire after 24 h and are purged, with everything under them, on the next demo creation. |
| `users` | Role `elder` or `caregiver`. A partial unique index allows exactly one elder per household. |
| `device_sessions` | Only the SHA-256 hash of a 256-bit token is stored. Has expiry (caregiver 30 d, elder 90 d), `revoked_at`, and a household-consistent FK. |
| `invites` | Only the code hash is stored. 15-minute expiry, single use. |
| `consents` | Partial unique index: at most one active consent per elder and kind. |
| `medications`, `medication_slots` | `dose_text` is display-only. No rule or AI tool writes it. |
| `medication_reports` | Phase 3. Status is `taken` or `not_taken`, as **reported by the elder**. There is no "verified" or "ingested" state. `caregiver_seen_at` means only that a caregiver saw the report. A partial unique index allows one active report per elder, medicine, date and slot (corrections supersede). |
| `wellness_events` | Unique per turn, kind and label, so retries can't duplicate. |
| `conversation_turns` | Text only; raw audio is never stored. `idempotency_key` is unique **per elder and role**, not globally. |
| `care_events` | Append-only feed, written in the same transaction as each domain change. It's the sync source and the audit trail. |
| `rate_limits` | Fixed-window counters in Postgres, so limits hold across instances. |

**Household consistency:** every care table carries `household_id`. A composite FK `(household_id, elder_id) → users(household_id, id)` makes it impossible to attach a record to an elder in another household.

## Auth and authorization
- **Starting a demo:** "Start synthetic demo" creates an isolated synthetic household and a caregiver device session.
- **Pairing devices:** a caregiver creates a pairing code (`XXXX-XXXX`, from a 30-character unambiguous alphabet, 15 min).
  - An elder code signs the device in as the household's elder.
  - A caregiver code creates a new named caregiver.
- **Redemption is atomic:** one conditional `UPDATE … WHERE used_at IS NULL AND expires_at > now() RETURNING` claims the code. A concurrent second redemption matches no rows. The user, session and audit event are created in the same transaction.
- **Pairing rate limit:** 10 attempts per 10 minutes per client IP (first `X-Forwarded-For` hop). Demo creation is limited to 10 per hour per IP.
- **Cookie:** `avoiceaway_session` is httpOnly and SameSite=Lax. It's Secure only when the request is HTTPS, so `http://localhost` works and HTTPS production gets Secure cookies. Mutating routes also reject a mismatched `Origin` header.
- **Revocation:** caregivers can sign out any device in their household. Elders can sign out only their own. Another household's session returns 404, so there's no probing.
- **Scoping:** every query takes `household_id` from the session, never from the request.

## Consent
- The elder grants or withdraws `share_care_records_with_caregivers` (text version `2026-11-27.v1`) on their own device.
- `requireCareRecordAccess()` blocks caregivers with `403 consent_required` until consent is active. Both the API and the caregiver page use it.
- Elders can always read their own records.

## Provider status
- `GET /api/health` reports `db` plus each provider's `{configured, verified, label}`.
- A key that's set gives `configured: true`, `verified: false`, label `"configured — connectivity not verified"`.
- `POST /api/providers/verify` (any signed-in device, 6 per hour per household) makes tiny real calls: a one-word Claude reply, a Sarvam transcription of 0.2 s of silence, and a Sarvam synthesis of "ok". Only if they succeed does the status become `verified <timestamp>`. A failure shows a safe message such as `Sarvam rejected the request (401).`
- The result is kept in server memory, so `verified` means "verified since this server process started". A removed key always shows "key not set".
- A missing key never throws.

## Voice turn (Phase 2)
```
elder taps Talk → MediaRecorder → decode → 16 kHz mono WAV (browser)
POST /api/voice/turn  (multipart "audio" or JSON {text}; Idempotency-Key header)
  1. role = elder; replay if this elder already stored this key (no provider call, no rate-limit spend)
  2. rate limits: 60 / household / hour, DAILY_VOICE_TURN_CAP / day globally
  3. Sarvam saaras:v4, language_code=unknown → transcript + detected language
     (language outside te/hi/en → the household's language)
  4. empty transcript → fixed "I couldn't hear you" text, nothing stored, no Claude call
  5. Claude (claude-haiku-5-5, effort low, thinking off) with the last 8 stored messages
  6. one transaction: store elder turn + assistant turn (+ a care event holding ids only)
GET /api/voice/tts?turn=<id>  → Sarvam bulbul:v3 speaks the stored reply (owner only)
```
- Raw audio is never stored. Transcripts are stored as `conversation_turns`; the shared `care_events` feed never contains what was said.
- Phase 2 has **no care tools**: nothing in this path can create medicine, wellness or alert records. Medication parsing starts in Phase 3.
- **Conversation provider is selectable:** `LLM_PROVIDER=anthropic|gemini` (`selectLlm()` in `src/server/providers/index.ts`). Unset means the first provider with a key (Anthropic preferred). An explicit choice whose key is missing fails with that key's name; it never falls back silently. Both adapters implement the same `ChatProvider` interface.
- **Gemini adapter** (`gemini.ts`): `POST /v1beta/models/{model}:generateContent`, key in the `x-goog-api-key` header (never the URL), `systemInstruction`, `thinkingConfig.thinkingLevel: MINIMAL`. It uses `generateContent`, which Google calls "legacy but fully supported"; Google's newer Interactions API is the recommended path for new work, but its stateless multi-turn request and response shapes were not documented clearly enough to build against, while `generateContent` was proven live.
- **Language rules:** detected language comes from Sarvam for speech. Typed text gets a language only from its script (Telugu or Devanagari letters); Latin text is "not detected" and the prompt says so. The spoken language of a reply follows the reply's own script (Telugu, Devanagari, else English), so an English question may be answered in Telugu and still be spoken correctly.
- Providers sit behind small interfaces (`SttProvider`, `TtsProvider`, `ChatProvider` in `src/server/providers/types.ts`). Tests inject stubs; there is no "fake mode" in the running app.
- Errors map to: `503 provider_not_configured` (names the missing key), `502 provider_rejected` or `provider_unavailable`, `504 provider_timeout`, `499 cancelled`.

## Family sync and the caregiver dashboard (Phase 4, built)
- **Feed.** `care_events` is the append-only feed. Every care write appends an event in the same transaction (`care.medication_reported`, `care.medication_changed`, `care.wellness_noted`, `consent.granted`, `consent.revoked`, `consent.sharing_changed`, `voice.turn`). Events carry ids and states, never the person's words.
- **Polling, not push.** The caregiver page asks `GET /api/care/version` (one number) every 2 s (10 s when the tab is hidden, and at once when it becomes visible). When the number changes it fetches `GET /api/care/dashboard?date=`. Measured end to end in the browser tests: 1.4 to 2.4 s. This works the same on Docker and serverless hosts. A stalled connection shows "Reconnecting…", then "Not up to date" after 15 s, with the last good information kept and labelled.
- **Dashboard content** is built from stored records only: medicine reports per scheduled time (reported taken, reported not taken, no report), corrections with their history, short wellness labels, and a summary written by templates (no model), so it cannot invent a condition, a feeling or an assurance. Conversations, exact words and audio are never included.
- **Consent.** Master consent (existing) plus per-kind choices the elder makes (`hide:medication`, `hide:wellness` rows in `consents`). Withdrawal and every choice appear in the feed, so open dashboards react within one poll. All reads are scoped by household and gated by role (caregiver only for the dashboard).
- **Read state.** `event_cursors` stores, per caregiver, the last feed event they marked as seen. "N new updates" counts only visible kinds. This is the base for acknowledgements.

## Proactive care, alerts and escalation (Phase 5, built)
Details, evidence and limits are in `docs/phase-reports/phase-5.md`. Summary of how it works:
- **Scheduler.** `runTick()` does four idempotent steps: create due prompts, settle answered or unanswered ones, climb the escalation ladder, send what is due. It runs (1) in-process every 15 s (`instrumentation.ts`, off with `AVOICEAWAY_SCHEDULER=off`) and (2) from `POST /api/internal/tick`, closed unless `CRON_SECRET` is set, for hosts that cannot keep a timer (serverless). Every step is keyed (unique dedupe keys, `FOR UPDATE SKIP LOCKED` leases), so two instances never double-send. Caregivers see when the scheduler last ran.
- **Prompts** (`proactive_prompts`). A reminder per scheduled time of day and one wellness check-in a day, stored as an assistant turn (so it can be spoken and the conversation continues from it). `shown` only when the elder's device fetched it. No answer in time: the family gets "no response", never "missed".
- **Alerts** (`alerts`, `notifications`). Raised by an explicit spoken emergency (fixed detector, no model) or the SOS button; one open alert per elder. Needs the elder's sharing consent to notify anyone. Notification states `pending, provider_accepted, delivered, acknowledged, failed` only move forward on evidence: provider-signed receipt, the caregiver's own screen, a tap, a keypress. Escalation: in-app plus text at once; a call to one caregiver at 2 min; calls to everyone not reached at 5 min; recorded "unreached" at 10 min. Retries: three tries with backoff for passing errors, none for refusals.
- **Telephony** is Twilio over `fetch` behind one interface (`src/server/alerts/telephony.ts`). Unconfigured means recorded as failed with the reason. Synthetic demo households never reach a real phone unless `TELEPHONY_ALLOW_SYNTHETIC=1`.
- **Emergency without AI.** Detection, the guidance, the alert and its first send never call a model or a voice provider. If the voice service fails, the device reads the same fixed words with its own speech engine, and the Call 112 button stays on screen.

## Phase 2 checks (not assumed now)
- Verify the exact Anthropic model identifiers and Sarvam STT/TTS model names, formats and language codes against official docs and real calls before coding against them.
- No AI SDK is installed in Phase 1.
