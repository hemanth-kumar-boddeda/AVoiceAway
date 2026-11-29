# Evidence

Every number below comes from a file in `docs/phase-reports/`. "Synthetic speech" means a text-to-speech voice read the sentences; it is not an older person on a phone, so recognition results are optimistic.

## Automated tests (28 Nov 2026)
unit 662, integration 318 (real PostgreSQL), end-to-end 53 passed (Playwright, production build; 1 Dec 2026 about 02:00 IST, on top of commit db41969 with uncommitted panel changes) = **1,033 passing**. Lint 0 errors. The scheduler end-to-end test failed once on 29 Nov at about 21:40 IST; the cause was not reproduced (it passed at about 01:50 IST) and is not proven. The test now asserts the specific morning prompt instead of an unordered first row.

## 35 labelled utterances, synthetic speech
Telugu 9, Hindi 9, English 9, Tenglish 4, Hinglish 4. Source: `phase-7-utterances.json`.

| Measure | Result |
|---|---|
| Intent correct | 30 of 35 = **85.7%** (below the 90% pilot target) |
| Character error rate, native script (17 cases) | 1.0% |
| Every key term recognised | 91.4% |
| Dose questions declined | 4 of 4 |
| Emergency phrases alerted | 4 of 5 before a fix; the fifth (a misheard Telugu "chest") now raises an uncertain alert (regression-tested, not re-run on speech) |
| Server-side latency per turn | median **1.43 s**, 90th percentile 2.34 s, max 2.46 s |

Latency excludes recording, upload on mobile data and reply playback. Two cases failed because the speech provider ran out of credit (HTTP 402) and were not retried; earlier-run results are used for them.

## Family sync (Playwright, two browsers)
12 updates, timed from the database commit to the family's screen: minimum 437 ms, **median 1,231 ms**, maximum 2,109 ms, polling every 2 s (`phase-4-sync-measurements.json`).

## Real phone call (28 Nov, Twilio trial account, owner's verified number, synthetic household)
- Alert raised, text message **refused by the trial** (templates only), recorded as failed and not sent.
- At about 2 minutes AVoiceAway started a call, Twilio accepted it, it was answered (state "delivered", noted "could be voicemail"), and pressing 1 moved the alert to **acknowledged**, with the evidence "pressed 1 during the call". Three signed status callbacks were accepted.
- A first attempt failed because the trial rejects inline call instructions; the fix serves them from a protected URL. The trial's request carried no signature, so the URL has a per-call token.
- Not yet confirmed: what the voice actually said (phone owner to confirm); the 5 and 10 minute escalation steps.

## Clean start
From a fresh clone with no `.env`, `docker compose up --build` started and `/api/health` returned ok with every provider "key not set".

## Mixed report check (29 Nov 2026)
One sentence can hold two things ("I took my BP tablet, but I feel tired"). A live check on an isolated synthetic household sent 9 typed sentences (3 Telugu-English, 3 English, 3 Hinglish), one per fresh household, to the real app with Gemini. All 9 returned a medicine question that waits for a spoken yes, with the feeling also noted. Limits: typed text, not speech; 9 sentences; free-tier model; no real person. Six automated tests cover it, including that a question is never turned into a report.
