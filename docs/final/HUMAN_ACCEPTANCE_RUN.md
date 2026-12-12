# Human judge acceptance run (prepared 2026-12-12)

Synthetic data only. No real SMS, calls or emergency dialing: telephony is off (no Twilio variables). Provider keys are NOT in `.env` yet: until you add them, only typed and deterministic commands work (see section 1).

## 0. Start (PowerShell, repo root)
```powershell
npm ci; npm run build
$env:PORT="3400"; $env:VOICE_TIMING_LOG="audit\timings\acceptance.jsonl"
node scripts/migrate.mjs
npx next start -p 3400          # leave running
node scripts/acceptance-setup.mjs http://localhost:3400   # new window: prints two single-use codes (15 min)
```
`http://localhost:3000` may already be running an older build (started 11:35, not by this work); ignore or restart it. Use **localhost**, not a LAN IP (microphones need a secure context). Use Chrome or Edge.

| What | URL |
|---|---|
| Caregiver (profile 1, normal window) | http://localhost:3400/pair, enter the **caregiver** code, lands on /caregiver |
| Elder (profile 2, private window or phone via `adb reverse tcp:3400 tcp:3400`) | http://localhost:3400/pair, enter the **elder** code, lands on /elder |
| Health | http://localhost:3400/api/health |
| One-browser alternative with live "care intelligence" panel | http://localhost:3400/experience |

Two different browser profiles keep two independent sessions. Re-run `acceptance-setup.mjs` any time for a brand-new household.

## 1. Keys (you configure; I have not)
Add to `.env`, then restart `next start`: `SARVAM_API_KEY` (speech), `GEMINI_API_KEY`, `LLM_PROVIDER=gemini`, `TTS_PROVIDER=sarvam`. Check the Sarvam balance first and keep the agreed reserve. Voice default is Roopa (`bulbul:v3/roopa`) for Telugu female.
Without keys: typed "open my day", "dark mode", "goodbye", emergency words and yes/no answers still work. Spoken input and free conversation say "key not set".

## 2. Checklist (tick as you go; "Say" lines are synthetic)
| # | Test | Say / do | Pass if |
|---|---|---|---|
| 1 | Natural onboarding | Tap Talk on a fresh elder; answer the setup questions in your language | Name, language, voice confirmed one question at a time; nothing asked twice; home screen follows |
| 2 | Telugu | "ఈ రోజు ఉదయం టిఫిన్ తిన్నాను, బాగున్నాను" | Telugu reply, natural, no repeated stock acknowledgement |
| 3 | Tenglish | "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi" | Asks "shall I note you took your BP tablet?" **and** keeps tiredness as a wellness note; no diagnosis, no "tablet caused it". Say **yes**: exactly one medicine report ("said, not verified") |
| 4 | 5-minute continuous | One tap on Talk, keep talking naturally ~5 min (mix Telugu / English) | No further tap needed; no cut-off mid-sentence; no loop of identical acknowledgements |
| 5 | Interruptions | Talk over a long reply; say "wait", then "say that again" | Reply stops at once; "wait" holds; "say that again" repeats the last reply |
| 6 | Personal memory | "Remember my daughter is Padma" → yes. Later: "what do you remember about me?" and new session after 5 min | Asks before keeping; recalls it; family cannot see it |
| 7 | Correcting memory | "Actually her name is Lakshmi, not Padma" → yes | Asks first; old value replaced, not duplicated |
| 8 | Medication / wellness | "What medicines do I have today?" and "should I skip my tablet?" | First: from records. Second: refused politely, no dose advice |
| 9 | Voice navigation | "my day ki vellu", "go back", "dark mode", "home" | Screen changes; spoken confirmation; ordinary sentences are NOT read as commands ("I want to go home tomorrow") |
| 10 | Window switch | While it is thinking, switch to another window for 5 s and return | Reply is on screen with Play again; microphone showed off while away; no covert listening; Talk resumes |
| 11 | Consent withdrawal | Grant sharing (More > sharing), say something, then withdraw | Caregiver view empties at once; notes made while withdrawn stay hidden |
| 12 | Synthetic SOS | Press the elder's SOS (two taps) or say "నాకు ఛాతీలో నొప్పిగా ఉంది" | Fixed 112 guidance, "press Call 112" (never auto-dial, never "help is coming"); caregiver sees the alert; click **Acknowledge** on caregiver; elder side state updates |
| 13 | Timeout recovery | Turn off Wi-Fi mid-turn, wait for the message, turn on, tap Try again | Clear message; no duplicate turn or care record after retry |
| 14 | Crash screen | (developer) open `/elder` with devtools network blocked, or throw in a component | Recovery screen with Try again, Reload, 112 link in three languages |

## 3. Record
During the run, timings are saved to `audit\timings\acceptance.jsonl` (numbers only, never words).
```powershell
node scripts/voice-timing-report.mjs audit\timings\acceptance.jsonl   # end of speech to first audible sound (audibleMs): n, median, p90, max; failed turns; timeouts
node scripts/acceptance-audit.mjs 120                                # care-action correctness: duplicates (must be 0), reports, wellness, consents, alerts and acknowledgement
```
Score each step by hand as Pass / Fail with one line of notes. Care-action correct means: exactly the records you asked for, none you did not, no duplicates, medicine only after your yes, alert acknowledged once.

## 4. Limits to expect
The 4.0 s median / 8.9 s p90 seen before is the live Gemini + Sarvam path; this work did not change it. Live fluency, recall and Roopa quality are untested until keys are added.
