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
- Telugu and Hindi interface text: the interface chrome is English; only AVoiceAway's spoken and alert lines are Telugu or Hindi. Not localized this phase.
- No real elder tried it. Orb colours and sizes are a design judgement.
- Contrast was set by tokens, not measured with a tool.

## Phase 7 mandatory checks (carried forward)
Real Twilio calls; real SMS delivery; acknowledgement receipts from a real call and text; native-language audio review (Telugu, Hindi); deployed scheduler verification. Plus the earlier QA items in `ROADMAP.md`.

---

# Phase 6, round 2: dark-mode redesign, localization, skill-driven critique

Reference used: https://avoiceawayapp.space/prototype/onboarding/ (language step: native-script names with English sub-label, a hello sample, a radio dot, a Preview control, a progress bar). Used for onboarding structure and accessibility, not cloned.

## Skills invoked (and what each did)
| Skill | Use |
|---|---|
| `frontend-design` | Design stance: avoid the SaaS-card kit, spend boldness on one thing (the orb), per-script typography |
| `impeccable` (critique) | Ran as two isolated sub-agents. A (design review, scored 26/40) and B (detector). `impeccable context` reported no PRODUCT.md, so init was not run (outside Phase 6 scope) |
| `web-design-guidelines` | Manual pass over the changed files: skip link, theme-color, `color-scheme`, `touch-action`, `text-wrap`, input `name`/`autocomplete`, focus-visible |
| `vercel-react-best-practices` | `async-parallel` on the elder page (six independent reads now run together); orb level kept in a ref (`rerender-use-ref-transient-values`) |
| `webapp-testing` | Followed its recon-then-act pattern, with the project's own Playwright suite instead of its Python helper |
Not run as separate commands: impeccable `typeset`, `animate`, `audit`, `polish` (their checks were done by hand from the critique; no PRODUCT.md or DESIGN.md exists). `impeccable init` was not run.

## What the critique found and what changed
| Critique finding | Change |
|---|---|
| P1 no type system | Per-script font stacks and taller line-height for Telugu and Devanagari (`:lang(te)`, `:lang(hi)`), a fluid greeting size. **No web font was added**: that needs a font download, which I will not do without your approval. Rendering depends on the phone's fonts (Nirmala, Noto, Apple) |
| P1 elder home not minimal, orb not owning the screen | Orb 22 rem (capped at 44% of viewport height), label under the sphere instead of on it, theme toggle moved into Settings, settings grouped under one heading, onboarding placed first |
| P1 onboarding off-reference | Native-script rows with English name and hello, preview control inside the row, progress bar on every step, larger step label, whole screen rewritten in the chosen language |
| P2 caregiver generic | Violet gradient removed (also the detector's only finding), small text raised, admin cards grouped under "Devices and services" |
| P2 English-only strings | Voice-unavailable, speech-failure and emergency-read-aloud notes localized |
| Not done | "Settings behind a route", AVoiceAway reading each onboarding question aloud, and a collapsible caregiver admin area. Each would break existing tests or cost voice credits; left for your decision |

## Localization
Telugu, Hindi and English for all essential elder controls (talk, status, errors, Call 112, alert, reminders, sharing, voice and manner, onboarding, sign out). Chosen in onboarding or by the always-visible language buttons; stored in `users.ui_language` (migration 0008), English until chosen. Server messages from the API (rate limits, some errors) are still English. **The Telugu and Hindi wording is a first draft and needs native-speaker review.**

## Measured accessibility
- **Stylesheet pairs** (`tests/unit/theme-contrast.test.ts`): 26 foreground/background pairs, dark and light, all at least 4.5:1.
- **Rendered text** (`tests/e2e/phase6-theme.spec.ts`, every visible text run against its real background; large text needs 3:1):

| Screen | Text runs | Lowest ratio |
|---|---|---|
| Elder, dark | 56 | 5.60:1 |
| Elder, light | 53 | 6.54:1 |
| Caregiver, dark | 80 | 9.39:1 |
| Caregiver, light | 51 | 6.72:1 |
Text on gradients and the WebGL canvas is not measured by the browser test (the one gradient was removed). Disabled controls are exempt.
- Touch targets at least 48 px for Call 112 and the alert button in all three languages at 360x640; no sideways scroll at 320, 360, 390 and 768 px in Telugu and Hindi; Call 112 and the alert button stay on screen after scrolling.
- Detector: `impeccable detect src/app` found 1 item (violet gradient), now 0. This is a pattern detector, not a layout judgement.
- Not done: screen-reader testing (no TalkBack or VoiceOver run), real-device WebGL, colour-blind simulation.

## Tests
| Suite | Phase 6 round 1 | Now |
|---|---|---|
| Unit | 474 | 482 (+8: contrast, localization) |
| Integration | 219 | 219 |
| Browser | 31 | 36 (+5: contrast, theme, localization, no-sideways-scroll, onboarding rows) |
| **Total** | **724** | **737**, all 724 earlier tests pass. Two of my own round-1 browser assertions were updated because choosing Hindi in setup now rewrites the screen in Hindi (disclosure and sharing lines). Typecheck clean, lint 0 errors, production build |

## Screenshots (`docs/phase-reports/phase-6-screens/`)
`before/` holds the round-1 light interface (9 files). The 19 numbered files are the new interface: dark home in English and Telugu, onboarding (language in English then Telugu, voice, address, sharing), orb listening and thinking, 360x640 Hindi and Telugu SOS, no-WebGL with reduced motion, light mode, desktop, caregiver dark and light with a live alert, caregiver mobile. Captured in headless Edge with synthetic data; the voice sample and preview controls were not played (no voice key).

## Still open for Phase 7
Real Twilio calls and SMS, acknowledgement receipts, native-language audio and text review (Telugu, Hindi UI wording too), deployed scheduler check, a bundled Telugu/Devanagari web font if you approve the download, real-device WebGL.
