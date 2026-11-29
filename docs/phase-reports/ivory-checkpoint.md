# Ivory Hearth checkpoint (local, not pushed)

Scope: Concept A design system across landing, elder (home, My Day, memory, sharing, settings, onboarding) and caregiver screens; enforceable speech budget; accessibility pass.

## Accessibility checks (tests/e2e/accessibility.spec.ts, phase6-theme.spec.ts, phase6.spec.ts)
- Keyboard: Talk reachable, visible focus ring (>= 2px outline), Enter starts, **Escape cancels** listening/thinking/speaking.
- 200% text: no sideways scroll; top bar wraps; Call 112 and Alert my family stay in view (emergency row is sticky).
- Targets: every control on the elder home >= 44px.
- Contrast: WCAG AA on all elder and caregiver screens, ivory and dark (phase6-theme).
- Reduced motion: orb stops animating (phase6).
- Not done: real screen-reader run (NVDA/TalkBack). Labels and live regions are reviewed in code only.

## Needs native-speaker confirmation
All Hindi and Telugu strings in `src/app/elder/i18n.ts` were drafted by the assistant, not by a native speaker. Highest priority: consent/sharing wording, alert-state wording, memory delete wording, onboarding questions, medicine confirmation prompts.

## Speech budget
`src/server/voice/budget.ts`: atomic daily + 30-day STT-seconds and TTS-characters limits before each live provider call. Tests: tests/integration/speech-budget.test.ts. Sarvam dashboard remains source of truth for spend.
