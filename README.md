<div align="center">
  <img src="public/branding/avoiceaway-logo.png" width="96" alt="AVoiceAway pearlescent orb" />
  <br />
  <img src="public/branding/avoiceaway-wordmark.png" width="420" alt="AVoiceAway" />
  <h3>Miles apart. Still together.</h3>
  <p>A voice-first care companion for older Indians and the families who love them.</p>
  <p><strong>Scaler × Wispr Flow · India Runs on Voice 2026 · Round 2</strong><br/>Everyday Access for All</p>
  <p>
    <a href="https://avoiceaway.onrender.com"><img src="https://img.shields.io/badge/Live%20product-321638?style=for-the-badge&logo=render&logoColor=white" alt="Open live product" /></a>
    <a href="https://avoiceaway.onrender.com/experience"><img src="https://img.shields.io/badge/Interactive%20demo-71588B?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Try interactive demo" /></a>
    <a href="https://youtu.be/2vrjKS6P-3w"><img src="https://img.shields.io/badge/Watch%20demo-BA3030?style=for-the-badge&logo=youtube&logoColor=white" alt="Watch the 2:58 demonstration" /></a>
    <a href="docs/submission/AVoiceAway-pitch-deck.pdf"><img src="https://img.shields.io/badge/Pitch%20deck-426655?style=for-the-badge&logo=readthedocs&logoColor=white" alt="Read the PDF pitch deck" /></a>
  </p>
  <p>
    <a href="https://youtu.be/2vrjKS6P-3w"><img src="docs/readme/video-thumbnail.jpg" width="900" alt="Watch the 2:58 AVoiceAway demo on YouTube" /></a>
  </p>
  <p>
    <img src="docs/readme/voice-to-care.gif" width="900" alt="Conceptual animation: Listen, Understand, Record, Connect. Validated voice interactions become consented care records and family actions." />
  </p>
  <p><a href="#-try-it-in-60-seconds">Quick start</a> · <a href="#-how-it-works">How it works</a> · <a href="#-architecture">Architecture</a> · <a href="#-evidence-and-testing">Evidence</a> · <a href="#-limitations-and-safety">Safety</a></p>
</div>

> **Grand Finale submission (13 Dec 2026):** [Download the final PowerPoint presentation](docs/submission/AVoiceAway-Grand-Finale.pptx). Includes current product screenshots and the four official judging criteria.

> [!NOTE]
> **Judge demo:** The hosted app uses isolated synthetic households. Do not enter real health details. Render's free service may take about a minute to wake after idle. The recorded demo is available immediately. Local Docker startup does not require any API keys; live voice and telephone features do.

## 🧡 What it is, why it matters, how it helps

**What it is.** AVoiceAway is a voice-first care companion. An older parent taps once and talks in Telugu, Hindi, English or a mix. Her family, far away, sees on their own dashboard only what she chose to share, and is alerted the moment she says she needs help.

**The problem.** Many older Indians live apart from their children. Care apps ask for typing, passwords and English, so the parent does not use them. The family falls back on a daily phone call that may not happen, and worries in between. Families also fear a tool that watches their parent.

**How it solves it.**

| Her side (voice only) | Family side (consented only) |
| --- | --- |
| She sets up by talking: name, age, language, and a clear spoken yes or no to sharing. | Her medicines, mood notes and conversations appear only after she agrees. |
| She says "I took my BP tablet" and the app records it as self-reported. | The family sees "Medication reported", never "verified". |
| She says "chest pain". The app raises an alert in under a second and tells her to press Call 112. | The family dashboard shows the alert at once, and the family is called if the live-call setup is enabled. |

**The product, as designed.** These two images are design mock-ups of the interface. The live product is the interactive experience linked above.

<div align="center">
  <img src="public/illustrations/bite/showcase-mobile-screens.webp" width="900" alt="Design mock-up: five phone screens. Tap to talk, listening, Today, Family, and Send an alert." />
  <br /><br />
  <img src="public/illustrations/bite/showcase-family-dashboard.webp" width="900" alt="Design mock-up: her phone beside the family dashboard on a laptop." />
</div>

**Why it can win.**
1. **Voice is the interface.** There is nothing to type, install or remember, so the person who needs it can actually use it.
2. **Consent is built in.** Care records stay private until she says yes. Emergencies never wait for consent.
3. **It is honest.** Reports are marked self-reported, and the app never claims to call 112 or to verify medicine.
4. **One live demo, one screen.** The experience page shows her phone and the family dashboard together, with a Care Intelligence strip (Heard, Understood, Confirmed, Recorded, Family action).
5. **Real tests behind it.** See the evidence and testing section below, and the limitations section for what is not claimed.

**Not claimed.** All demo data is synthetic. This is a hackathon prototype, not a medical or emergency service. Live phone calls run only on a presenter-enabled server with telephony configured; the public hosted demo has calls turned off.

## ⚡ Try it in 60 seconds

| Hosted experience | Local, no keys |
| --- | --- |
| Open [the interactive experience](https://avoiceaway.onrender.com/experience). | Clone and run the Docker commands below. |
| It opens already connected: a fictional Lakshmi and her family dashboard, side by side. Tap Talk and speak; her setup, consent, medicines and any emergency show up on the family side as they happen. | Open `http://localhost:3000/experience`. |
| Try a Telugu, Hindi, English or code-mixed medicine report and inspect Care Intelligence and family updates. | Inspect the interface, pairing, consent, care views and provider status. |

```bash
git clone https://github.com/hemanth-kumar-boddeda/AVoiceAway.git
cd AVoiceAway
docker compose up --build
```

Open **http://localhost:3000**. PostgreSQL is created and migrated automatically. No `.env` file or API keys are required. The app exposes port `3000` (`APP_PORT` override); database port `54329` (`DB_PORT` override) is bound to localhost. Check `curl http://localhost:3000/api/health` for database and provider status.

A fresh clone without keys was verified on 30 Nov 2026: both containers healthy, migrations successful, `/` and `/experience` returning 200, database OK and providers marked `key not set`. Voice and calls are not simulated when credentials are missing.

## 💜 Why AVoiceAway exists

A mother lives in Vizag. Her son works in Hyderabad. Their daily check-in depends on a phone call that may not happen. Small screens, unfamiliar English interfaces and typing make ordinary digital tasks harder for many older adults.

India had approximately **149 million people aged 60+ in 2022** (UNFPA & IIPS, *India Ageing Report 2023*). This is the broader population, not a claim that all are potential customers.

AVoiceAway makes speaking the primary interface: a parent can report medication, ask about recorded history, share how they feel or request help in their own language. Their family sees only information they explicitly consent to share.

## 🎙 How it works

> “Nenu morning BP tablet vesukunna, kaani koncham tired ga undi.”

The system recognizes speech, identifies the medicine report and wellness update, checks applicable rules, confirms the action and records separate timestamped events. With consent, the family dashboard updates. A later question about medication is answered from recorded history rather than model memory.

| Feature | What the prototype does |
| --- | --- |
| 🎙️ **Multilingual voice** | Telugu, Hindi, English, Tenglish and Hinglish with Sarvam speech and Gemini or Claude replies. |
| 🫧 **Reactive orb** | Voice-centered UI with a pearlescent Three.js orb, accessible controls and reduced-motion support. |
| 🤝 **Conversation first, then pairing** | One short greeting, then ordinary talk. Name and age are optional; family sharing is a separate spoken yes. Devices join with a one-time household code. |
| 💊 **Care records** | Timestamped, self-reported medicine, wellness, meals and activity records; history lookup and ambiguity clarification. |
| 🧠 **Care Intelligence** | Event-only trace: heard → understood → confirmed → recorded → family action; not transcripts or model reasoning. |
| 👪 **Family dashboard** | Consent-based care updates, medication schedules and acknowledgement; never labels absence of a report as a missed dose. |
| 🔔 **Proactive check-ins** | Scheduled reminders and wellness prompts; browser and server must remain available. |
| ☎️ **Family alerts** | In-app notifications and authorized Twilio voice calls with press-1 acknowledgement. Trial SMS is currently unsuccessful. |
| 🛡️ **Safety and cost controls** | Deterministic rules, validated intent, duplicate prevention and database-enforced speech budgets. |

### Conversation behaviour (branch `voice-conversation-v2`)

Tested with stub providers and a fake microphone only. **Not yet verified on a real phone.**

- No spoken questionnaire. The conversation model proposes facts and actions; code decides what is written.
- A regular medicine mentioned in talk becomes a draft only after a yes, for the family to check. No dose, no reminder.
- Family sharing and medicine records need a clear yes to the exact question. A question that was talked over is asked again.
- Talking over the reply stops it, also while it is being prepared. "ఆగు" or "wait" pauses; "ఇక చాలు" or "goodbye" ends.
- After about 20 seconds of silence there is one spoken prompt; after another 20, listening stops. Silence never raises an alert.
- Speech-to-text is told the chosen language. Words that come back in another Indian script are asked for again.
- It works only while the page is open. At a usage limit listening stops; Call 112 and the alert button remain.

## 🎬 See the working product

<div align="center">
  <a href="https://youtu.be/2vrjKS6P-3w"><img src="docs/screenshots/alert-acknowledged.jpg" width="800" alt="Actual recorded product frame showing family acknowledgement of an alert" /></a>
  <p><strong><a href="https://youtu.be/2vrjKS6P-3w">Watch the 2:58 recorded demonstration →</a></strong></p>
</div>

Actual captures of the current interface, with a fictional household (Lakshmi and Ravi, synthetic data):

<div align="center">
  <img src="screens/bite/xp-populated-1440.png" width="900" alt="The experience page: Lakshmi's phone beside the family dashboard, with the Care Intelligence strip showing sharing consent granted and the family now seeing shared information." />
</div>

| Telugu home, one tap to talk | Medicines: reported, never verified |
| --- | --- |
| <img src="screens/bite/home-te-390.png" width="300" alt="Lakshmi's phone in Telugu with a large Tap to talk button" /> | <img src="screens/bite/dash-medication-1440.png" width="560" alt="Family medication view: BP tablet reported taken at 11:06 am, told to AVoiceAway by the elder, not checked" /> |
| **Ask for help, with a confirmation** | |
| <img src="screens/bite/sos-390.png" width="300" alt="Send an alert to Ravi now? They will only be told that you asked for urgent help." /> | |

The screenshots show the current interface. The linked video shows an earlier version of the setup flow, so use the live experience for the current product.

The animated header is a conceptual workflow illustration, not a recording of a live interaction. The screenshots and the live experience are the actual product evidence.

## 🏗 Architecture

```mermaid
flowchart LR
  E["Elder · browser mic"] -->|16 kHz audio| T["Voice turn API"]
  T --> STT["Sarvam STT"] --> S["Safety rules"]
  S --> LLM["Gemini / Claude"] --> V["Zod validated intent"]
  V --> R["Deterministic care rules"] --> DB[("PostgreSQL")]
  T --> TTS["Sarvam TTS · optional ElevenLabs"] --> E
  DB --> F["Family dashboard"]
  DB --> CI["Care Intelligence"]
  S -->|Help requested| A["Alert service"] --> F
  A --> TW["Authorized Twilio call"] --> ACK["Press 1 acknowledgement"]
```

The model proposes; application rules decide what can be written. Ambiguous medicine, time or date triggers clarification. Idempotency keys and database uniqueness prevent duplicate records. No raw audio is stored.

<p align="center">
  <img alt="Next.js 15" src="https://img.shields.io/badge/Next.js%2015-321638?style=flat-square&logo=nextdotjs&logoColor=white" />
  <img alt="React 19" src="https://img.shields.io/badge/React%2019-321638?style=flat-square&logo=react&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-321638?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind%204-321638?style=flat-square&logo=tailwindcss&logoColor=white" />
  <img alt="Three.js" src="https://img.shields.io/badge/Three.js-71588B?style=flat-square&logo=threedotjs&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL%2017-426655?style=flat-square&logo=postgresql&logoColor=white" />
  <img alt="Docker" src="https://img.shields.io/badge/Docker-426655?style=flat-square&logo=docker&logoColor=white" />
</p>

Also uses Drizzle ORM, GSAP, Vitest and Playwright. See [architecture documentation](docs/architecture.md).

### Provider dependencies and fallbacks

| Provider | Purpose | Configuration and fallback |
| --- | --- | --- |
| Sarvam AI | Regional speech recognition and synthesis | `SARVAM_API_KEY`; clear unavailable status if not configured. |
| Gemini / Claude | Conversation and structured intent | `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`, `LLM_PROVIDER`; no guessed care records if a turn fails. |
| ElevenLabs (optional) | Alternative TTS | `ELEVENLABS_API_KEY`; Sarvam fallback. |
| Twilio | SMS attempt and authorized family calls | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`, `PUBLIC_BASE_URL` (HTTPS); show failed/unsent states honestly. |
| PostgreSQL | Persistent records and budgets | Managed or local database; health check reports availability. |

Copy [`.env.example`](.env.example) to `.env` only for features requiring credentials. Secrets remain server-side and git-ignored. STT and TTS budgets are enforced in the database.

## 📊 Evidence and testing

| Measured prototype evidence | Result |
| --- | --- |
| Intent recognition on 35 labelled synthetic utterances | **30/35 (85.7%)**, below the 90% target |
| Server voice-turn processing | **1.43 s median**, 2.34 s p90 |
| Record-to-family-screen update (local) | **1.23 s median** |
| Telephone acknowledgement | Real call and press-1 acknowledgement in earlier tunnel demonstration |
| Hosted provider checks, 30 Nov | Typed-input turns with real Sarvam audio in Telugu/Tenglish and Hindi; hosted physical mic and telephone acknowledgement not independently verified in that check |

No real elderly-user pilot has been conducted. See [evaluation evidence](docs/gitbook/evidence.md) and [phase reports](docs/phase-reports/).

| Automated checks | Command | Last documented full-suite result |
| --- | --- | --- |
| TypeScript | `npm run typecheck` | Clean |
| Unit | `npm run test:unit` | 705/705 |
| Integration (PostgreSQL) | `npm run test:integration` | 319/319 |
| End-to-end | `npm run build && npx playwright test` | 54/54 |
| Live provider tests | `npm run test:live` | Spends real provider quota; see phase reports |

**1,078 passing automated tests** in the reported full suite. These are engineering checks, not clinical efficacy evidence. The later cleanup was verified with typecheck and unit tests.

<details>
<summary><strong>Local development and repository layout</strong></summary>

```bash
npm ci
docker compose up -d db
cp .env.example .env
npm run db:migrate
npm run dev
```

```text
src/app/         Landing, elder, caregiver, pairing, experience and API routes
src/server/      Voice, onboarding, care rules, alerts, providers, auth, DB
src/lib/         Browser mic session and scene logic
drizzle/         SQL migrations
tests/           Unit, integration, E2E and live checks
scripts/         Migration, provider checks and evaluation
docs/            Architecture, evidence, screenshots and submission artifacts
public/          Brand assets and licensed illustrations
```

</details>

## 🧭 From Saathi to AVoiceAway

AVoiceAway extends the original Round 1 idea, **Saathi — Always a voice away**. The problem and voice-first accessibility goals are unchanged.

| Round 1 promise | Round 2 delivery |
| --- | --- |
| Natural multilingual voice | Implemented |
| Medicine reporting and history | Implemented |
| Consent-based family updates | Implemented |
| Emergency alerts and acknowledgement | Implemented; authorized call demonstrated earlier, trial SMS fails |
| Proactive wellness check-ins | Partial; browser/server availability required |
| Native Android background listening | Future work |
| Offline emergency phrase recognition | Future work |
| Cellular SMS fallback | Future work |

### Proposed 30-day pilot · 30 elders and consenting caregivers

| Target (not achieved results) | Measure |
| --- | --- |
| ≥90% independent voice task completion | Observed core tasks without caregiver assistance |
| ≥90% intent accuracy | Labelled real utterances, per language |
| 30% fewer missed medication reports | Baseline vs pilot; absence of a report is not a missed dose |
| ≥85% scheduled check-in completion | Answered / sent |
| ≥95% controlled alert delivery | Provider delivery evidence; acknowledgement measured separately |
| ≥80% improved confidence and caregiver reassurance | Participant surveys |

First recruitment through adult children, extended families, senior citizen associations and resident welfare associations; Telugu and Hindi households first. A family subscription is proposed only after pilot validation. See the [pitch deck](docs/submission/AVoiceAway-pitch-deck.pdf) for the launch plan, dependencies and costs.

## 🛡 Limitations and safety

> [!IMPORTANT]
> AVoiceAway is a hackathon prototype, not a medical device or emergency service. It never diagnoses, advises medication doses or automatically calls 112. Family acknowledgement does not mean assistance has arrived. The red Call 112 control remains available for the user to initiate a call.

- Medicine records are self-reported, never proof of ingestion. No report does not mean a dose was missed.
- Explicit elder consent precedes sharing; withdrawal hides shared information. Family views show short labels, not transcripts or model reasoning. No raw audio is stored.
- All demo households are synthetic. No real elder or clinical evaluation has been conducted.
- Trial SMS fails (`provider_rejected`). Keep devices apart during calls to avoid speaker audio reaching the elder microphone.
- Browser must stay open; no offline mode, native background monitoring or cellular SMS fallback yet. Render can sleep when idle.
- Cold-start replies can be slow; global and session limits constrain live usage.

## 📦 Round 2 submission

| Deliverable | Link / evidence |
| --- | --- |
| Public GitHub code | [AVoiceAway](https://github.com/hemanth-kumar-boddeda/AVoiceAway) |
| One-command Docker | [`docker-compose.yml`](docker-compose.yml) · [`.env.example`](.env.example) |
| Original event work | First commit dated 27 Nov 2026; approximately 25,000 lines of TypeScript, tests and SQL as documented in the repository |
| Video (under 3 minutes) | [YouTube · 2:58](https://youtu.be/2vrjKS6P-3w) |
| Pitch deck | [8-page PDF](docs/submission/AVoiceAway-pitch-deck.pdf) |
| Optional live link | [avoiceaway.onrender.com](https://avoiceaway.onrender.com) |

### How it was built

Designed, directed and reviewed by Hemanth Kumar. AI-assisted development used Claude Code for coding help and Wispr Flow for dictation. Wispr Flow is not integrated into the product; AVoiceAway's speech pipeline uses Sarvam. The owner-provided Wispr Flow screenshot showed 8,815 total words, 81 WPM and a three-day streak, not project-specific dictation counts. See [Wispr Flow evidence and its limits](docs/submission/wispr-flow-evidence.md).

MIT licence: [LICENSE](LICENSE). Microsoft Fluent Emoji illustrations: [attribution](public/illustrations/ATTRIBUTION.md).

---
<div align="center">
  <strong>Independence should never mean being alone.</strong><br/>
  <em>Miles apart. Still together.</em>
</div>
