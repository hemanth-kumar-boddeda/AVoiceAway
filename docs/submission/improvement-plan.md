# Approved improvement plan (29 Nov 2026)

Deadline treated as **29 Nov** until the dashboard is confirmed. Tests: 797 passing, 1 end-to-end test skipped by its own time-of-day guard (`tests/e2e/alerts.spec.ts`, first hour after midnight local time). No official judging weights exist; nothing below is a score.

## Order of work
| # | Item | Owner | Status |
|---|---|---|---|
| 0 | Confirm dashboard deadline, criteria, fields | You | OPEN |
| H1 | Speech credit top-up (your confirmation first), then real microphone test | You | OPEN |
| H2 | One uncut recording: spoken mixed sentence, dashboard, SOS, real call, press 1, acknowledged (tunnel reopen approved for synthetic testing; the call itself needs you ready with your phone) | You and me | OPEN |
| H3 | Show a failure path on camera: speech down, typed fallback, pending or failed alert states | You | OPEN |
| H4 | 3 volunteer sessions using `validation-protocol.md`; report counts only | You | OPEN |
| H5 | Cost per turn from real invoices (after H1) | You and me | OPEN |
| H6 | Native Telugu and Hindi check of the lines used in the video | You | OPEN |
| M1-M5 | Licence, public repo, push (approval), video, upload, submit (approval) | You | OPEN |
| S1 | Public HTTPS deployment, CSP header, cinematic edit | Needs approval | After the video exists |

## Experience review run on 29 Nov (isolated synthetic household, typed input, Gemini)
- **Contextual memory:** within a conversation AVoiceAway recalled "Anu is coming tomorrow morning" in 2 of 2 follow-up questions. Small sample.
- **Tenglish:** "Naaku konchem bhayam ga undi" got a short Telugu reply asking if she is scared.
- **Mobile accessibility (Pixel 7 size):** all 25 controls have 50 px or larger tap areas (radio and checkbox rows 54 px or more), minimum text 15.75 px, no sideways scroll, every control named, one h1, live regions present.
- **Failure recovery:** with an invalid speech key the screen says AVoiceAway could not speak the reply and shows the text; typed input still works.
- **Not tested (needs speech credit or a person):** real microphone, male and female voices by ear, spoken onboarding, native-language quality.
- **Defects found:** none that justified a code change. No code was changed.
