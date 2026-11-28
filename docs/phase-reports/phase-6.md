# Phase 6: voice-first interface

Branch `phase-4-family` (continued). Status: **built and tested; awaiting your verification.**

## Read this first
- **No UI reference files were supplied** (none in the repo or the session). The design follows your written brief. If you have references, send them and I will align to them.
- **Reminders reach the elder only while the elder page is open.** There is no push channel. This is now stated on the elder screen and on the caregiver Alerts card (`reminder-disclosure`).
- Nothing about calls, texts or delivery changed. **No real Twilio call or SMS was sent in this phase.**

## What was built
| Area | Behaviour |
|---|---|
| Voice orb | Raw WebGL iridescent sphere (no new dependency). States come from the real conversation: idle, listening (driven by the live microphone level from the same stream being recorded), thinking, speaking. Playback is not routed through Web Audio, so audio is unaffected |
| Fallbacks | No WebGL, shader failure, or lost context: a CSS orb with the same four states. Reduced motion: no animation loop, a single frame per state change, CSS animation off. The orb is decorative (`aria-hidden`); the status text and the Talk/Tap to send/Thinking/Stop label say what is happening |
| Elder home | One screen: greeting, orb as the Talk button, status line, typed input, settings below |
| Emergency bar | Fixed to the bottom: **Call 112** (`tel:112`) and two-tap **Alert my family**, with the server's alert status and false-alarm button. Visible without scrolling at 360x640 and after scrolling. Height measured so nothing hides behind it |
| Onboarding | Optional card (never a gate): language, woman's or man's voice with "Hear this voice", form of address, sharing. Each choice saves at once; "Not now"/"Skip" closes it for good. New: `users.onboarded_at` (migration 0007), `GET/POST /api/elder/setup`, `GET /api/voice/sample` (elder-only, one fixed sentence per language, 12 per hour). If no voice service is configured the sample says so |
| Caregiver | New colour tokens, status chips for delivery states, live alerts outlined, larger day tabs, reminder disclosure. Delivery wording unchanged and evidence-based |
| Accessibility | Targets at least 48 px, 18 px base text, focus ring, reduced motion, no sideways scroll at 360 px, contrast tokens chosen at 4.5:1 or better |

## Tests (actual results)
| Suite | Before | Now |
|---|---|---|
| Unit | 474 | **474 pass** |
| Integration | 217 | **219 pass** (+2: setup persistence and isolation) |
| Browser | 26 | **31 pass** (+5: 112 and alert button in view; WebGL and no-WebGL; orb follows listening and reduced motion; onboarding and sample honesty; skip and caregiver disclosure) |
| **Total** | **717** | **724. All 717 earlier tests pass unchanged.** Typecheck clean, lint 0 errors (6 warnings), production build OK |

The 5 new browser tests found and fixed two real problems: the typed-message box pushed the page 10 px wider than a 360 px phone, and the orb's glow showed a square edge.

## Screenshots
`docs/phase-reports/phase-6-screens/` (Edge, headless; synthetic data): first-run home, full page, four onboarding steps, orb listening (fake microphone) and thinking, 360x640 phone, SOS confirm and sent, no-WebGL with reduced motion, desktop, caregiver desktop and mobile with a live alert. The script that made them is `scripts/phase6-screenshots.spec.ts.txt`.

## Not verified
- **WebGL on real phones**, especially older Android: tested only in headless Edge. The fallback exists for this.
- The male and female **voice samples were not played**: no voice service key here. The path is tested only for honest failure.
- Telugu and Hindi interface text: the interface chrome is English; only Saathi's spoken and alert lines are Telugu or Hindi. Not localized this phase.
- No real elder tried it. Orb colours and sizes are a design judgement.
- Contrast was set by tokens, not measured with a tool.

## Phase 7 mandatory checks (carried forward)
Real Twilio calls; real SMS delivery; acknowledgement receipts from a real call and text; native-language audio review (Telugu, Hindi); deployed scheduler verification. Plus the earlier QA items in `ROADMAP.md`.
