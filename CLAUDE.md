# Saathi — Always a voice away

## Mission and constraints
Build an original voice-first eldercare web prototype for Scaler × Wispr Flow India Runs on Voice, Everyday Access for All. Work inside the existing repository. Deadline: 30 Nov 2026, 11:59 PM IST; one submission. Public GitHub, docker-compose.yml, approximately 300+ lines of original code written during the event (exclude vendor skills/templates), main screen starts without API keys, public/unlisted YouTube demo <=3 minutes, text-readable PDF <=10 MB. Live URL optional; keep submission links available through Dec 2. Do not invent judging weights or results.

## Product and scope
P0: real microphone -> multilingual STT -> contextual structured intent -> validated care action -> persistent record -> caregiver synchronization -> natural spoken confirmation. Support Telugu, Hindi, English, Tenglish and Hinglish; clarify ambiguous speech in the same language. Example: “Nenu morning BP tablet vesukunna, kaani koncham tired ga undi” records two separate events. History questions read the database, not model memory. P1 after P0 passes: daily check-ins/retries, missed-response notifications, explicit SOS, caregiver acknowledgment/escalation, brief friendly everyday conversation. Future: native Android offline emergency detection, background listening and cellular SMS. No simulated feature presented as live.

## Architecture
Prefer Next.js App Router, TypeScript, Tailwind, PostgreSQL (local Docker and managed production), Sarvam STT/TTS and Claude API behind replaceable server-only adapters. Validate structured output with schemas; deterministic domain rules authorize writes. Choose simple polling or an appropriate realtime mechanism compatible with deployment; document its actual behavior. Use Vitest and Playwright. Keep UI temporary until core workflow passes; then apply user references. No microservices or MCP server unless justified. Claude Pro coding subscription does not pay runtime API costs.

## Safety and privacy
Self-reported medication is not verified ingestion; absent report is not missed dose. Resolve medicine/date/time ambiguity before writing; use idempotency keys and database uniqueness, handle negation, corrections and retries. Never diagnose or advise dosage. Explicit emergency requests/SOS create auditable events promptly; ambiguous distress needs clarification. Distinguish pending, provider-accepted, delivered (only with evidence), acknowledged, failed and escalated. Acknowledgment is not proof help is on the way. Offer direct emergency calling access; never imply guaranteed emergency response. Consent, scoped caregiver authorization, minimal data, no persisted raw audio, synthetic demo data only. Keep secrets server-side, out of Git, logs and screenshots. Restrict public demos to isolated synthetic sessions and rate-limit costly APIs. Never expose real care records or publicly tunnel an authenticated/private environment.

## Skill routing (selectively, not all at once)
Inspect .claude/skills/*/SKILL.md and actual frontmatter names. Use available skill via Skill tool or corresponding slash command; if unavailable, follow the underlying checklist manually and say so. Project instructions and user-approved phase scope override generic skill suggestions. Announce selected skills in one line. Read only relevant references. Review third-party scripts/hooks before executing; no automatic installs, public exposure, payments, deployments or credential access without approval.

| Trigger | Skill / workflow |
|---|---|
| New milestone or unclear scope | Superpowers brainstorming, writing-plans; bounded plan, no needless worktrees or parallel agents |
| Care logic, persistence, authorization | test-driven-development; failing test first, minimal fix, regression |
| Failure, flaky audio, broken sync | systematic-debugging; reproduce, inspect evidence, isolate cause, fix and retest |
| Before declaring phase complete | verification-before-completion; fresh commands and actual results |
| React audio lifecycle, data fetch, rendering | Vercel react-best-practices (often vercel-react-best-practices) |
| Reusable stateful components | Vercel composition-patterns (often vercel-composition-patterns) |
| Sarvam/Claude integration | claude-api for Anthropic SDK; official Sarvam docs for Sarvam; mcp-builder only if an actual MCP server is required |
| UI phase only | frontend-design; use impeccable init/shape if available, then critique, polish, typeset, animate or simplify as supported by installed version |
| Design/accessibility review | web-design-guidelines and impeccable audit; verify contrast, focus, keyboard, large targets, reduced motion, regional scripts |
| Browser acceptance | webapp-testing; actual Playwright browser checks, console/network inspection, screenshots; fake mic fixtures labeled, separate real mic tests |
| Deployment after approval | deploy-to-vercel (actual installed name); validate persistence, HTTPS microphone access, secure env, rate limits; no public deploy without approval |
| Research/product planning | Trailblazers product/research only if installed and reviewed; otherwise manual source-backed research |
| Temporary tunnel | Trailblazers ngrok only if installed/reviewed and explicitly approved; synthetic data only, shut down after use |
| README, pitch narrative | doc-coauthoring; evidence-backed claims and clear judge setup |
| Visual identity | brand-guidelines only as a process reference; use Saathi brand, not Anthropic colors |
| Pitch PDF | pptx/pdf skills as appropriate; inspect text extraction, render, file size and readability |
| Additional workflows | Hackathon marketplace and Awesome index are reference-only; do not copy starter applications or activate duplicates |

## Phase gates
1. Foundation: inspect tools; Next.js skeleton, schema/migrations, synthetic seed, health route, provider status, Docker and tests. No keys required for startup. Minimal elder/caregiver shells.
2. Voice: real mic permissions, STT/TTS, language switching, session context, cancellation, error handling; test actual utterances early.
3. Care: multi-intent parsing, confirmation when ambiguous, log/history, dedupe, negation and persistence tests.
4. Family: scoped access, timestamped timeline, actual cross-session sync and refresh persistence.
5. Proactive/emergency: durable scheduler and alert state machine if time permits; retries, controlled escalation tests, visible failure. No invented delivery.
6. UI: supplied references, living iridescent orb driven by real microphone/playback state, calm accessible typography, large mic/SOS, reduced motion, fallback without WebGL. Preserve all existing behavior.
7. QA/deploy: test at least 30 labeled multilingual utterances if feasible; measure accuracy, clarification, latency from end of speech, and actual results. Target routine responses within 3 seconds; report measured values. Test duplicates, denial, offline/API failures, permission boundaries, mobile widths and Docker clean start with empty credentials. Friend independently clones and starts. Verify live URL if deployed.
8. Submission: original code history, README, public repo, demo <=3 min, PDF <=10 MB with problem, users and sourced market size, dependencies/cost/outage plan, launch plan, actual tests. Preserve proposed 30-day/30-elder pilot and clearly label Round 1 targets (90% independent tasks, 90% intent accuracy, 30% fewer missed reporting events, 85% check-in completion, 95% controlled alert delivery, 80% confidence/reassurance); not achieved results unless measured.

## Working protocol
At session start read git status, ROADMAP.md and latest phase report if present. Ask for approval before moving beyond assigned phase. Plan briefly, implement smallest slice, run targeted tests, review diff, run relevant regression checks, update phase report with commands and evidence, and commit only when authorized. No fabricated logs or success claims. Maintain README, ROADMAP.md and concise phase reports; avoid repeatedly rewriting documentation. Use Sonnet for routine implementation, Opus only for hard architecture/debug/review if available. Do not spawn costly parallel agents by default. Preserve context in repository docs rather than rereading all skills. Stop at phase boundary, state blockers and next action. Do not submit or publish anything on user's behalf without approval.
