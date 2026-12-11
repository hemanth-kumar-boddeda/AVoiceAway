import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://avoiceaway:avoiceaway_local_dev@localhost:54329/avoiceaway_e2e";
const PORT = Number(process.env.E2E_PORT) || 3100; // set E2E_PORT if another app holds 3100
const VOICE_PORT = PORT + 1;
// E2E_BASE_URL targets an already-running server (e.g. the Docker stack) instead of starting servers.
// It must point at a disposable database: the suite truncates E2E_DATABASE_URL.
const EXTERNAL = process.env.E2E_BASE_URL;
export const BASE_URL = EXTERNAL ?? `http://localhost:${PORT}`;
// A second server with PLACEHOLDER keys, only so the elder page renders its microphone UI.
// Its browser calls to /api/voice/* are intercepted by the tests; no provider is ever contacted.
export const VOICE_UI_BASE_URL = `http://localhost:${VOICE_PORT}`;

// next start reads the developer's .env, so every provider variable is set explicitly (blank = not set).
const NO_PROVIDERS = { VOICE_FAST: "", ANTHROPIC_API_KEY: "", SARVAM_API_KEY: "", GEMINI_API_KEY: "", LLM_PROVIDER: "", CLAUDE_MODEL: "", GEMINI_MODEL: "", SARVAM_TTS_SPEAKER: "", DAILY_VOICE_TURN_CAP: "", ELEVENLABS_API_KEY: "", TTS_PROVIDER: "", ELEVENLABS_VOICE_ID: "", ELEVENLABS_MODEL: "", ELEVENLABS_SPEED: "", ELEVENLABS_DAILY_CREDITS: "", ELEVENLABS_TOTAL_CREDITS: "", TWILIO_ACCOUNT_SID: "", TWILIO_AUTH_TOKEN: "", TWILIO_FROM_NUMBER: "", PUBLIC_BASE_URL: "", TELEPHONY_ALLOW_SYNTHETIC: "", TELEPHONY_AUTHORIZED_NUMBERS: "", PRESENTER_TOKEN: "", CLIENT_IP_SOURCE: "", CRON_SECRET: "e2e-cron-secret", AVOICEAWAY_SCHEDULER: "off" };
const PLACEHOLDER_PROVIDERS = { ...NO_PROVIDERS, ANTHROPIC_API_KEY: "placeholder-not-a-real-key", SARVAM_API_KEY: "placeholder-not-a-real-key" };

const serverCommand = (port: number) => `node scripts/create-db.mjs && node scripts/migrate.mjs && npx next start -p ${port}`;

// Default: runs the production build (`npm run build` first) against a disposable avoiceaway_e2e
// database, with AI keys forced empty so the keyless path is what gets tested.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  projects: [
    {
      name: "mobile-chromium",
      use: {
        ...devices["Pixel 7"],
        // PLAYWRIGHT_CHANNEL=msedge (or chrome) reuses an installed browser instead of Playwright's download.
        channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
        permissions: ["microphone"],
        // Chromium's built-in fake microphone (a test tone). Real-microphone checks are manual and reported separately.
        launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${path.resolve("tests/fixtures/fake-speech.wav")}`, "--autoplay-policy=no-user-gesture-required"] },
      },
    },
  ],
  webServer: EXTERNAL
    ? undefined
    : [
        {
          command: serverCommand(PORT),
          url: `http://localhost:${PORT}/api/health`,
          reuseExistingServer: false,
          timeout: 120_000,
          env: { DATABASE_URL: E2E_DATABASE_URL, ...NO_PROVIDERS },
        },
        {
          command: `npx next start -p ${VOICE_PORT}`,
          url: `${VOICE_UI_BASE_URL}/api/health`,
          reuseExistingServer: false,
          timeout: 120_000,
          env: { DATABASE_URL: E2E_DATABASE_URL, ...PLACEHOLDER_PROVIDERS },
        },
      ],
});
