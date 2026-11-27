# Phase 4: family and caregiver connectivity (28 Nov 2026)

Status: **built, tested and demonstrated across two real browser sessions; awaiting your approval for Phase 5.** The Sarvam, Gemini and ElevenLabs Alice pipeline, the conversational behaviour and the medical safety rules are unchanged. Synthetic data only. Nothing in Phase 5 (notifications, acknowledgements, alerts, escalation) is built or claimed.

## What exists now
| Area | What the user gets |
|---|---|
| **Caregiver dashboard** (`/caregiver`) | One day at a glance, phone first, two columns on wider screens. A summary written from templates (no model). Each medicine time shown as **Reported taken at 8:12 am**, **Reported not taken at 9:05 am** or **No report** ("this does not mean it was missed"). Corrections show their history ("Corrected: taken at 3:22 am, now not taken"). Short wellness labels with times (symptom, mood, meal, sleep, activity). Today, yesterday and two days back. "Last conversation with Saathi" time. Never a transcript, the elder's exact words, or audio |
| **Live sync** | The page asks `GET /api/care/version` (one number from the care feed) every 2 s, 10 s in a hidden tab, immediately on return. A change triggers one fetch of the day. A visible bar shows **Live**, **Reconnecting…** or **Not up to date**, plus "Last updated N seconds ago". After 15 s without contact it says plainly that what is shown may be out of date and keeps the last good information, labelled. It recovers by itself |
| **Elder control** | Master consent (existing) plus two choices on the elder's own screen: *which medicines I say I took* and *how I feel, what I ate, how I slept, what I did*. A hidden kind is shown to family as "has chosen not to share", not as empty. Every change is in the care feed, so open dashboards react within one poll. Withdrawing consent makes everything vanish at once, including history |
| **Read state** | `event_cursors`: "N new updates since you last looked" per caregiver, only counting kinds the elder shares; "Mark as seen" |
| **Honest saving** | If the wellness check cannot run (provider trouble), Saathi now says in the person's language that it could not note that down and asks them to tell it again; nothing is stored and family sees nothing. A sentence claiming a save is never allowed unless the system saved |
| **Native-script names** | Found in the live run: speech recognition writes "BP tablet" as "బీపీ టాబ్లెట్". The demo medicines now carry Telugu and Hindi aliases, and any message that says "tablet", "medicine" or similar triggers the narrow follow-up even when no alias matches. The elder still confirms aloud before anything is written |
| **Several notes in one sentence** | "I had two idlis for breakfast and my knee hurts" now saves both |

## Architecture and Phase 5 preparation
`docs/architecture.md` now describes the sync design and a Phase 5 outbox: `notifications` table fed from the same feed, the fixed state set (pending, provider_accepted, delivered only with evidence, acknowledged, failed, escalated), per-recipient acknowledgement rows appended to the feed, and an independent scheduler tick. **None of it is built.** "Seen on the dashboard" is explicitly not an alert acknowledgement and not proof that help is coming.

Migration `0003`: `event_cursors`. Sharing choices reuse the `consents` table (`hide:medication`, `hide:wellness`), so there is no other schema change.

## Tests
- **Unit 398, integration 150, browser 15: all pass (563; the earlier 532 are all kept).** Typecheck clean; lint 0 errors (4 warnings in scripts); production build succeeds.
- **Integration** (dashboard): consent gate, caregiver-only, withdrawal, household isolation, proposal invisible until confirmed, confirmed report with time, correction with history, wellness labels without the elder's sentence, day selection and invalid dates, hiding and re-sharing each kind (dashboard and digest), idempotent choices, only the elder can choose, new-update counting and seen markers, honest failure when the wellness check fails and recovery on retry, native-script medicine names, multiple notes.
- **Browser, two real sessions** (`tests/e2e/dashboard.spec.ts`; elder and caregiver in separate browser contexts against the production build): consent opens the dashboard; a medicine report, a correction, and a wellness note appear by themselves; hiding and re-sharing wellness; a simulated outage shows Reconnecting then Not up to date, and recovery; consent withdrawal removes everything; plus an access-control test (strangers 401, elder on the caregiver endpoints 403, caregiver cannot change sharing 403, bad category 400, cross-site request refused). The e2e server has no AI keys, so the records the voice path would write are inserted into PostgreSQL the way the voice path writes them (row plus feed event in one transaction); the elder's consent and sharing actions go through the real elder UI.
- **Synchronization delays measured in those tests:** consent 1.36 s, medicine report 1.85 s, correction 2.37 s, wellness note 1.87 s, hiding a kind 2.38 s, re-sharing 1.86 s, recovery after an outage 1.86 s, consent withdrawal 1.92 s. All under the 3 s target; the test allows 3.5 s for a loaded machine.
- **Keyless Docker Compose** (separate project, all keys blank): starts, applies migration 0003, caregiver dashboard 403 before consent and 200 after, "assistant not configured" shown, typed emergency still returns fixed guidance, hiding a kind works.

## Live demonstration across two real browsers (`scripts/live-two-sessions.mjs`, log in `live-two-sessions.log.txt`, screenshots in `phase-4-screens/`)
Real Sarvam speech recognition, real Gemini, real ElevenLabs voice, real PostgreSQL. The elder's sentences were made with Sarvam text-to-speech and played into the browser's fake microphone, so the real microphone path ran (recording, 16 kHz WAV upload, recognition). It is not a human voice.
1. Caregiver browser open: "waiting for consent". The elder taps share: the dashboard opened 1.2 s later.
2. Elder says in Telugu "నేను ఈరోజు ఉదయం బీపీ టాబ్లెట్ వేసుకున్నాను". Recognition heard it correctly; Saathi asked "ఈ ఉదయం BP tablet వేసుకున్నారని రాసుకోమంటారా?". The caregiver slot stayed **no report**.
3. Elder says "అవును": "సరే, రాసుకున్నాను." The caregiver page showed **reported taken** about 2.5 s after the reply (the script's number includes closing the elder's browser; the browser tests above measure 1.4 to 2.4 s).
4. Correction: Saathi asked to change it to not taken; after the yes the caregiver page showed "not taken" with "Corrected: taken at 3:36 am, now not taken".
5. "I had two idlis for breakfast and my knee hurts a little": both notes saved and shown (meal, symptom); the elder heard "I've noted that" after the save.
6. The elder withdrew consent: everything disappeared 2.4 s later (no wellness list present).
- **Provider failure shown honestly:** by this run the ElevenLabs daily credit guard had been used up by earlier runs. Saathi did not speak the replies aloud and told the elder "Saathi's voice is resting for now, so you can read my reply instead. If this is an emergency, press the red Call 112 button." Records and the dashboard were unaffected.

## Remaining limitations
- **Sync is polling.** Worst case is the 2 s poll plus a fetch; measured 1.4 to 2.4 s in the browser tests and about 2.5 s in the live script. A hidden tab polls every 10 s until it becomes visible. Many caregivers or very slow networks would take longer; the page says when it is behind.
- **The browser tests insert the care records** (the e2e server has no AI keys). The live script covers the voice-to-database path with real providers, but with synthetic speech and one run.
- **Not verified by a human:** the dashboard's look and wording, the accessibility of the status bar beyond the semantic markup and contrast, and the Telugu and Hindi fixed sentences. Screenshots are only at phone width. No screen-reader test was done.
- **No push, SMS or email.** Nothing notifies a caregiver when the page is closed. "Mark as seen" is information only.
- **Wellness capture still depends on the model**, backed by narrow follow-up questions that can fail (free-tier limits); a failure is now said aloud, but the note is not saved until the person repeats it.
- **Language drift** (an English message sometimes answered in Hindi or Telugu) is still not fixed.
- The summary is English only; wellness labels appear in the language the elder used.
- Elder-side: there is no screen showing what family currently sees, and sharing choices cover only two kinds (medicines, wellness notes).
- The demo medicines' names are synthetic ("Amlodipine (synthetic)"). Real aliases in other scripts must be added by the household or are caught by the "tablet" words.
- ElevenLabs credits for voice were used up by repeated live runs; the guard stopped speech as designed. Emergency audio is still generated live (no approved recordings).

## Not done (Phase 5 and later)
Notifications and acknowledgements, scheduled check-ins, alert states, escalation, emergency calls or caregiver alerts, the elder-side "what family sees" view, native-speaker review.
