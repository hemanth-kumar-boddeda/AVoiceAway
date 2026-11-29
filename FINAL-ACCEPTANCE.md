# AVoiceAway: final acceptance matrix

Status as of 29 Nov 2026. Classes: **R** verified through real interaction, **A** verified through automated tests only, **F** failed, **N** not tested, **L** known limitation. Nothing here is a claim beyond its class. Automated tests use mocked or synthetic providers; they do not prove real-world speech quality.

## Latest regression results (commit d326ec3 plus the uncommitted visual changes in this cycle)

| Suite | Result | Note |
|---|---|---|
| Unit (Vitest) | 662 of 662 passed | an earlier one-off unrelated failure was not reproduced |
| Integration (Postgres) | 318 of 318 passed | |
| Playwright e2e (Edge, mobile and desktop) | 53 passed, 0 skipped, 0 failed (1 Dec 2026, about 02:00 IST) | the scheduler reminder test in alerts.spec.ts failed once on 29 Nov about 21:40 IST (unanswered instead of shown). Not reproduced (passes now); unproven hypothesis: an unordered first row picked another slot's prompt. The test now selects the morning prompt explicitly. It still skips itself in the first hour after midnight IST |
| Typecheck / lint | tsc --noEmit clean; eslint 0 errors, 1 old warning in api/care/drafts/[id]/route.ts | |

## Feature matrix

| Feature | Class | Evidence |
|---|---|---|
| Real microphone, Sarvam STT/TTS, Telugu conversation on a physical phone | R (partly) | Owner tested on a physical phone and rated the visual experience 4 of 10 (not the voice). Detailed voice results of that session were not given to me, so none are claimed here |
| Telugu, Hindi, English, Tenglish, Hinglish handling | A | language-policy, voice-turn, language-consistency tests; 35 synthetic utterances earlier |
| Persistent language preference, male and female voice | A | integration tests; per-voice Sarvam profiles unit tested; voices chosen by the owner listening to audition samples |
| Name-personalised replies, memory, correction, forgetting, consent | A | integration tests |
| Hands-free loop, pauses, interruption | A | Playwright with a fake microphone device; **not** a real-voice test |
| Orb reacts to real microphone and playback level | A | analyser wiring covered by e2e with fake audio. Real-device feel: N |
| Twelve scene backgrounds and contextual illustrations | A | screenshots with mocked server replies (scene and visuals mocked); `visualsForTurn` unit tested |
| Medicine draft, caregiver verification, spoken self-report | A | integration and e2e. Self-report is never shown as verified ingestion |
| Elder and caregiver pairing into one household | R | scripted check: caregiver and elder rows share one household id |
| Real-time family dashboard | A | polling (about 2 s), not push |
| Emergency alert and caregiver acknowledgement | A | tests; one real Twilio call observed earlier; telephony now disabled. Acknowledgement is not proof help is coming |
| Session persistence, reconnect | A | e2e |
| Provider and microphone failure handling | A | unit and e2e |
| Household isolation, access gate, speech budget | A | integration; gate rotated and old key returns 401 (R) |
| Three-panel /experience | A | e2e and screenshots; full live run with real speech: N |
| Wispr Flow usage | N | none recorded and none claimed |
| Live HTTPS URL, GitHub push, deployment | N | nothing pushed or deployed |

## Visual comparison with the original storyboard (docs/concept/storyboard-concept.png)

Final design direction (latest owner instruction): no decorative pictures. The Fluent Emoji illustrations were removed from the elder screen (assets remain in public/illustrations, unused). The elder's reply is now the large headline on the scene colour. The demo stage hides typing (/elder?stage=1).

Before this cycle the phone screen was one ivory page with a small orb (about 85 CSS px visible on short phones) and 50 px icons in the top-right corner. Changes: per-scene pastel backgrounds visible, orb about doubled with idle breathing and organic edge motion, illustrations tried beside the orb then removed (see above), `viewport-fit=cover` plus safe-area top padding. Remaining gaps against the storyboard: no per-scene large hero compositions (shield, weekly pill row, 112 header, phone pair) and no large title per scene. Those would be new design work.

Screenshots: `docs/phase-reports/screens-v2/<width>/contact-sheet.png` (mocked server replies, real UI).

Captured (mocked server replies, real UI): 12 scenes at 320x568, 360x640, 375x812, 390x844, 414x896, 430x932; three-panel stage at 1366x768 and 1920x1080 with no vertical or horizontal scroll (scrollHeight equals viewport height). Not captured: orb recording, long Telugu/Hindi caption screens; the caregiver panel is unchanged.

## Remaining blockers

1. `alerts.spec.ts` scheduler test: one unexplained failure on the first run, skipped by its own midnight guard since.
2. Live test of the new visuals on the owner's phone.
3. Round 2 rules and deadline: confirm on the dashboard (public page says 29 Nov, brief says 30 Nov).
4. No orb recording yet; no final three-panel recording yet.
