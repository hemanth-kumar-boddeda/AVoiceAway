# Finale: manual onboarding fixes and mobile pass (7 Dec 2026, branch `finale`)

## Changed
- Manual setup has an optional name (same check as the spoken name), reopens from the elder menu, and keeps profile, first finish time and consent.
- A finished, nameless elder is shown as "Your elder"; an unfinished one stays "Elder (not set up yet)".
- `/experience` camera controls only with `?cam=1`; caregiver voice diagnostics are under "Advanced settings".
- `ANTHROPIC_API_KEY` is used at runtime (`src/server/providers/index.ts`), so it was kept.
- Mobile: no sideways scroll on `/experience`, larger checkboxes and pairing controls, shorter landing page, caregiver jump links, sharing state first.
- `playwright.config.ts` accepts `E2E_PORT`.

## Evidence
- `npm run lint`: 0 errors, 10 warnings. `tsc --noEmit`: clean.
- Unit 803/803, integration 384/384, Playwright (Edge, `E2E_PORT=3200`) 61/61.
- Rebuilt image, keyless: pairing, code reuse refused, cross-site and caregiver rename refused, name sync, consent grant/withdraw, medicine, SOS and acknowledgement.
- Screenshots (git-ignored): `docs/phase-reports/screens-ux/{before,after}`. No sideways overflow at 360/390/412/430/1366; Telugu and Hindi checked at 360/430.

## Not verified
Physical Android, real microphone/voice providers, native-speaker review of the five new Telugu and Hindi strings.

## Final polish (8 Dec 2026)
- Alert status line follows the screen language (`uiLanguage`), not the spoken one. Stored data unchanged.
- In-app notices read "Not yet shown / Shown on their screen", failed receipts retry, and the card says when no text or call was queued.
- Hindi and Telugu consent translations (`src/app/elder/consent-translations.ts`) above the recorded English; version unchanged. **Native-speaker review pending.**
- Phone `/experience`: no drawn handset; top controls only with `?cam=1`.
- Orb halo, shorter emergency row, caregiver alert spacing, one primary landing button.
- Evidence: `tsc` clean; lint 0 errors, 10 warnings; unit 804/804; integration 384/384; Playwright (Edge, `E2E_PORT=3200`) 63/63; screenshots at 360/390 in `screens-ux/polish`; keyless Docker rebuilt.
- Not verified: physical phone, real microphone/providers, real SMS/calls.
