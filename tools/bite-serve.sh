#!/bin/bash
# Starts the Bite preview on :3510 against the isolated avoiceaway_shots database. Placeholder keys only: no provider or phone can be reached.
cd "$(dirname "$0")/.." || exit 1
DATABASE_URL=postgres://avoiceaway:avoiceaway_local_dev@localhost:54329/avoiceaway_shots VOICE_FAST= GEMINI_API_KEY= LLM_PROVIDER= ELEVENLABS_API_KEY= TTS_PROVIDER= TWILIO_ACCOUNT_SID= TWILIO_AUTH_TOKEN= TWILIO_FROM_NUMBER= PUBLIC_BASE_URL= TELEPHONY_ALLOW_SYNTHETIC= TELEPHONY_AUTHORIZED_NUMBERS= PRESENTER_TOKEN= REAL_HOUSEHOLDS_ENABLED= SARVAM_API_KEY=placeholder-not-a-real-key ANTHROPIC_API_KEY=placeholder-not-a-real-key AVOICEAWAY_SCHEDULER=off exec npx next start -p 3510
