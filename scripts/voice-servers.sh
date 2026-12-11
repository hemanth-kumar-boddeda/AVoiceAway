#!/usr/bin/env bash
# Start the two stable engines for the microphone comparison (the natural engine is started as in memory/README: voice-poc, port 3230).
#   3000  v3 Ritu       (default TTS: bulbul:v3 / ritu)
#   3002  v4 Flash      (SARVAM_TTS_PROFILES default from docker-compose.yml)
# Both write their browser timings to audit/timings/timings.jsonl, tagged with VOICE_ENGINE_LABEL. Usage: scripts/voice-servers.sh [build]
set -euo pipefail
cd "$(dirname "$0")/.."
source ~/.nvm/nvm.sh >/dev/null && nvm use 22 >/dev/null
export NODE_USE_SYSTEM_CA=1 DATABASE_URL=${DATABASE_URL:-postgres://avoiceaway@localhost:5432/avoiceaway_demo}
export SPOKEN_MODEL_TIMEOUT_MS=${SPOKEN_MODEL_TIMEOUT_MS:-12000} # one budget for STT + every model call of a spoken turn; a cap, not a speed-up
export VOICE_TIMING_LOG="$PWD/audit/timings/timings.jsonl"
[ "${1:-}" = build ] && npx next build
V4=$(grep -o 'SARVAM_TTS_PROFILES:-[^}]*' docker-compose.yml | head -1 | sed 's/^SARVAM_TTS_PROFILES:-//')
mkdir -p audit/timings
VOICE_ENGINE_LABEL=v3-ritu nohup npx next start -p 3000 > audit/timings/v3.log 2>&1 &
VOICE_ENGINE_LABEL=v4-flash SARVAM_TTS_PROFILES="$V4" nohup npx next start -p 3002 > audit/timings/v4.log 2>&1 &
sleep 4; curl -s -o /dev/null -w "3000 %{http_code}\n" localhost:3000/; curl -s -o /dev/null -w "3002 %{http_code}\n" localhost:3002/
