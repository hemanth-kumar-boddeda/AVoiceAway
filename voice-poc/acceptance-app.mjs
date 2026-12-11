// The app for the acceptance test: own database, this machine only, phone calls and texts forced off.
// From the repository root, after `npm run build`:  node voice-poc/acceptance-app.mjs [--paid]
// Without --paid no AI key reaches the app, so nothing can be billed.
// Once: docker exec avoiceaway-db-1 createdb -U avoiceaway avoiceaway_acceptance
import assert from "node:assert";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import nextEnv from "@next/env";

// Set to empty (not deleted): Next.js would otherwise read the real values from .env.
const off = [
  "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER", "TWILIO_TWIML_MODE", "TELEPHONY_ALLOW_SYNTHETIC",
  "TELEPHONY_AUTHORIZED_NUMBERS", "TEST_CAREGIVER_PHONE", "PUBLIC_BASE_URL", "PRESENTER_TOKEN", "ELEVENLABS_API_KEY",
];
if (!process.argv.includes("--paid")) off.push("SARVAM_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY");
for (const key of off) process.env[key] = "";

process.env.DATABASE_URL = "postgres://avoiceaway:avoiceaway_local_dev@localhost:54329/avoiceaway_acceptance";
process.env.TTS_PROVIDER = "sarvam"; // the same voices as Pipecat, so the two engines compare fairly
process.env.SARVAM_TTS_PROFILES = readFileSync("docker-compose.yml", "utf8").match(/SARVAM_TTS_PROFILES:-([^}]+)\}/)[1];

nextEnv.loadEnvConfig(process.cwd());
for (const key of off) assert.strictEqual(process.env[key], "", `${key} must be empty`);
console.log(`phone calls and SMS: off. AI keys: ${process.argv.includes("--paid") ? "ON (billed)" : "off"}`);

for (const args of [["scripts/migrate.mjs"], ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3101"]]) {
  const { status } = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}
