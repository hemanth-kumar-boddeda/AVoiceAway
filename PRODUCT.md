# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

<!-- Elder app is an installable PWA (manifest, service worker); caregiver side is a responsive web dashboard. Native Android is disclosed future work. -->

## Users

**Primary: Indian elders aged 60+**, including people with limited technical literacy, reduced eyesight and difficulty typing. They speak Telugu, Hindi, English, or code-mixed Tenglish and Hinglish. They use the product alone at home, often by voice, sometimes hands-free.

**Secondary: adult children living away from their parents.** They want calm reassurance about everyday wellbeing and a truthful record, not surveillance. The proposed paying customer is this adult child through a family subscription, subject to pilot validation (not yet validated).

## Product Purpose

AVoiceAway is a multilingual, voice-first elderly-care companion. It helps older Indians live independently while keeping their families meaningfully connected through natural conversation and consent-controlled care updates.

A conversation must become a meaningful real-world care action, not merely an AI-generated response. Success means the elder is understood in her own language, the right records are written only when rules allow, and the family sees an honest picture within seconds.

Name: AVoiceAway. Tagline: **Miles apart. Still together.** Creative concept: **A little closer.** Personality: warm, trustworthy, intelligent, reassuring, human.

## Positioning

Not a general-purpose chatbot. The value is the complete care workflow: natural multilingual speech, validated intentions, persistent database-backed records, consent-controlled family updates and accountable emergency actions. The model proposes; deterministic application rules authorize every write. It complements human companionship services (e.g. Jeevana, Papa) by being present between visits, at any hour, in the elder's own language (see `docs/gitbook/competitive-analysis.md`).

## Operating Context

- Elder side: microphone in a phone or laptop browser, hands-free talk with interruption, language/theme/speech-pace preferences, spoken app control.
- Family side: independent caregiver dashboard (Today, Alerts, Medicines, Sharing, Devices) on a separate session, paired by one-time code. Two browser windows on one laptop is a real demo setup.
- Emergency path: Call 112 always one tap; SOS creates an auditable alert; caregiver acknowledges; escalation at 2 / 5 / 10 minutes with an honest "unreached" state; authorized Twilio calls with phone acknowledgment (currently configuration-disabled).
- Stack facts: Next.js App Router, TypeScript, PostgreSQL, Sarvam STT/TTS, Gemini/Claude behind replaceable adapters, Docker Compose that starts without API keys.

## Capabilities and Constraints

Intended core experience: Telugu/Hindi/English/Tenglish/Hinglish conversation; voice-first onboarding with confirmed identity; hands-free conversation and interruption; personal memory with consent; medication, wellness, meals and activity reporting; several care intentions from one utterance; database-backed history; proactive check-ins and medicine reminders; My Day journal; consent-controlled family updates and withdrawal; SOS, caregiver notification, authorized phone calls, acknowledgment and escalation; accessible language, theme and speech preferences.

**Status is governed by `docs/final/CONTINUITY_MATRIX.md` and `docs/final/PRODUCT_LEDGER.md`, not by this list.** Today those record, among others: real phone calls adapter intact but **OFF** (config); SMS partial (Twilio trial rejects); stored emergency recording **not present** (browser speech fallback only); speculative voice streaming built but default off; Android background listening, offline emergency phrase spotting and cellular SMS are **future roadmap**; pilot targets are targets, not measured results; live-microphone reliability and median reply under 3 s are **not shown to be met**. Never present planned or disabled features as live verified.

Terminology: a medicine report is "reported taken / reported not taken / no report", never "missed". Delivery states are pending, provider accepted, delivered (provider evidence only), acknowledged, failed, escalated.

## Brand Commitments

- Name, tagline and concept above are binding.
- Telugu and Hindi are first-class: native-script fonts, natural wording, nothing speaks before language is chosen.
- Synthetic demo data only; no real care records.

## Evidence on Hand

Measured and verified numbers live only in `docs/final/PRODUCT_LEDGER.md` (e.g. live session median 4.0 s end of speech to reply; typed soaks 44/44). Round 2 deck and README: `docs/submission/`. Not on hand and not to be fabricated: native-listener naturalness scores, live-microphone soak results, pilot outcomes, real-phone acknowledgment on the current candidate, testimonials, customers, pricing validation. The Round 1 proposal is not in the repository.

## Product Principles

1. Voice comes first; typing is a fallback.
2. Independence without isolation.
3. One conversation can produce multiple meaningful care actions.
4. The model proposes; deterministic application rules authorize actions.
5. Privacy and consent are fundamental: scoped access, minimal data, no persisted raw audio, withdrawal hides data at once.
6. Medication reports are self-reported, not medically verified; absence is never "missed".
7. Never diagnose, prescribe, advise dosage or falsely promise emergency assistance. Acknowledgment is not proof help is coming.
8. Never fabricate delivery, acknowledgment, care records or provider success.
9. Keep important actions (Call 112, alert family) accessible during provider failures.
10. Simplicity for elders outranks decorative complexity.

## Accessibility & Inclusion

Elders with reduced eyesight, low technical literacy and difficulty typing: large type, 48px minimum touch targets, high-contrast pairs (target WCAG AA or better), enlarged system text without clipping, reduced motion, WebGL fallback, regional scripts (Telugu, Devanagari), visible state that does not rely on sound. Screen-reader (VoiceOver/TalkBack) verification has not yet been run.
