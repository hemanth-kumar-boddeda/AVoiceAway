# Recording runbook: 2 minutes 55 seconds (YouTube limit: 3:00 or less)

Written 30 Nov 2026 for the owner. **Nothing in this file has been run live end to end.** Each step says what it needs and how it is checked. If a live step fails on the day, use the fallback; do not edit the recording to hide a failure.

## Before recording (about 10 minutes)
1. `docker compose up -d` on the laptop. Check `curl http://localhost:3000/api/health`.
2. For the call climax only: `node scripts/tunnel.mjs --out <file outside the repo> --telephony`. It stops the app, starts ngrok against nothing, restarts the app with the gate on and exactly one authorized number (`TEST_CAREGIVER_PHONE` in `.env`), checks that from inside the container and from the public address, then writes the links. If it prints "closing:", nothing is exposed; read the reason.
3. Open the laptop link (it carries the key once), then `/experience`, press Start, then press H to hide the controls. The dashed "Presenter camera" box disappears; keep the camera in the bottom-right corner.
4. Allow the microphone once. Use headphones to avoid the reply being heard as speech.
5. Speech budget before filming: check the counters (4,500 TTS characters and 1,800 STT seconds per day). A full run uses roughly 1,200 characters; the call clip adds about 250.

## Timeline
| Time | Scene | What happens | Real or fallback |
|---|---|---|---|
| 0:00 to 0:12 | Opening, spoken to camera | "My mother lives in another city. She will not type, and I do not want to be the one who always calls." Three screens visible | Live, you |
| 0:12 to 0:40 | Onboarding in Telugu | Elder speaks, name and age appear on the elder screen, the Care Intelligence ledger fills line by line | Live Sarvam. Fallback: typed box, said so on screen |
| 0:40 to 1:05 | A small family moment | Elder says what she cooked and a coming event; the family screen shows one short "little moment" | Live. Only what the elder says; no feelings inferred |
| 1:05 to 1:30 | Medicine report | Elder names a BP tablet; the family screen shows a draft that says "only what they said"; the family member verifies against the prescription | Live. Never shown as verified adherence |
| 1:30 to 2:25 | Assistance call | Elder says she needs her family (or taps Alert my family); the authorized phone rings in the family member's language; press 1; all three screens change; the elder is told in her language that the family member saw it, "not that help has arrived" | Live call. **Fallback:** show the recorded call log and the "waiting" state truthfully; do not simulate |
| 2:25 to 2:45 | Call 112 | Point at Call 112, always one tap. No real emergency call is made | Live |
| 2:45 to 2:55 | Goodbye | Elder says goodbye; the microphone stops; orb returns to rest | Live |

## Subtitles
English subtitles for every Telugu or Hindi line, added in the video editor from what was actually said. Write them after recording, not before.

## What each claim is backed by
| Claim | Backed by |
|---|---|
| Hands-free speech after one tap | Existing voice tests; physical-device result not yet recorded |
| Language stays Telugu or Hindi through code-switching | Unit tests (language policy); not yet re-tested live |
| Call in the recipient's language | New: Telugu uses a Sarvam audio clip (`/api/telephony/audio`), Hindi and English use Twilio's own voice. Unit-tested as TwiML only. **Not yet heard on a real call** |
| Press 1 acknowledgement | Verified once on 29 Nov with a real call; callback code unchanged, now reachable through the gate (unit-tested) |
| Only an authorized number is rung | Integration test; tunnel script checks the container setting before opening |

## Wispr Flow
No usage is logged. If you used Wispr Flow while building tonight, log the date and a recording in `wispr-flow-evidence.md` before saying so in the video. If not, say nothing about it.

## After recording
Stop the tunnel with Ctrl+C in its window (it closes ngrok first, then turns the gate and telephony off). Confirm `docker compose exec -T app sh -c 'echo [$TWILIO_ACCOUNT_SID$TELEPHONY_ALLOW_SYNTHETIC$TELEPHONY_AUTHORIZED_NUMBERS]'` prints `[]`.
