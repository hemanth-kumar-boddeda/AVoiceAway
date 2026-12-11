# Voice conversation v2 (branch voice-conversation-v2, from 6cee506)

## Checkpoint 2026-12-08: stages 1 and 2

- Scripted spoken onboarding removed. First Talk speaks one greeting and finishes setup; every later turn is conversation.
- The model proposes name, age, address form, declines, sharing start/stop and yes/no to a pending memory or sharing question.
  Code decides: `voice/onboarding.ts` (profile), `care/spoken-consent.ts` (sharing, answers).
- Sharing needs a clear yes to the fixed question. A model "yes" never grants it and never records a medicine.
- Usage limit: accurate message; hands-free listening stops at the first refusal. Server emergency allowance unchanged.

## Verified (stub providers, no live calls)

`npm run test:unit` 816 passed. `npm run test:integration` 408 passed. `npm run lint` 0 errors. `npm run build` ok.
Playwright 65 passed using installed Chrome (bundled browser missing), run before the last three server-only changes.

## Checkpoint 2026-12-08: interruption, recognition, care, behaviour

- Interruption cause fixed: reply level was compared at 3x the microphone level. New detector in `lib/vad.ts` compares raw levels,
  learns each reply's echo for 0.4 s (no interruption possible in that window) and needs about 0.3 s of voice.
- Speaking while a reply is being made drops that reply. The request still completes, so an emergency in it is not lost.
- A "yes" after a talked-over question repeats the question (sharing, memory, medicine, medicine draft).
- Pause words no longer end the session. One quiet prompt, then a silent stop.
- Sarvam: `language_code` = chosen language, `mode` unchanged (`transcribe`). Docs list `te-IN` as valid but do not say how it
  treats mixed English: judge on the phone. Kannada-script cause: auto-detection (inferred; the audio was not kept).
- Security review finding, fixed: "don't share it, ok" could read as yes. The same held for "not ok" in medicine confirmations.
- Spoken medicine drafts restored as ordinary conversation (`care/spoken-medicine.ts`).

## Not verified

No live Gemini or Sarvam call and no physical device: interruption on the Pixel, echo on its speaker, pause words through real
speech-to-text, the language hint, reply wording and voice are all untested. Browser tests have no acoustic echo.
Not restored: spoken setup questions for voice choice and family connection (voice changes by asking; family joins by code).
