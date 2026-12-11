# Real-human voice acceptance: budget (estimate, 2026-12-11)

No paid call has been made for this document. All provider balances are ESTIMATES from our own ledgers; neither Sarvam nor Gemini exposes a balance API we can read. The owner must read both dashboards before approving.

Rates used (same as `audit/live-spend.json`): Sarvam TTS INR 2-3 per 1,000 characters and STT about INR 30 per hour (both incl. 18% GST); Gemini about US$0.0036 per call, 1-2 calls per care turn.

## Current counters (read from `avoiceaway_demo`, table `rate_limits`)
| Counter | Used | Cap | Left |
|---|---|---|---|
| TTS characters | 2,362 | 2,800 | 438 |
| STT seconds | 174 | 480 | 306 |

The caps in `.env` are the effective ceiling. 438 TTS characters is about 2 replies: **Group A, B and C cannot run without raising caps** (a new approval) or using a fresh database.

## Estimate per group (typical reply 200 chars, user utterance 10 s, Telugu 112 reply 230 chars)
| Group | Voice turns | STT s | TTS chars | Sarvam INR | Gemini US$ | Free parts (UI/DB only) |
|---|---|---|---|---|---|---|
| A Greeting, code-switch, thinking pause, interruption | 6 | 70 | 1,200 | 2.4-3.9 | 0.03 | none |
| B Medication negation, confirm, DB record, recall | 6 | 60 | 1,100 | 2.2-3.6 | 0.04 (2 calls per care turn) | DB row check, family dashboard refresh |
| C Consent withdrawal, explicit SOS, notification, ack | 3 voice | 30 | 500 | 1.0-1.7 | 0.01 | SOS tap, consent toggle, notification, acknowledge are free (fixed guidance, no model) |
| **Total** | 15 | 160 | 2,800 | **5.6-9.2** | **0.08** | |

Suggested approval (Sarvam, with ~25% margin): **INR 12 and Gemini US$0.15**, caps STT 300 s and TTS 3,500 chars on a fresh counter, **no calls/SMS**. Remaining original balance must stay at or above the INR 36 floor already set (check dashboard first).
