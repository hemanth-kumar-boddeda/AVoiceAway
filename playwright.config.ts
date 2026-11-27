import { defineConfig, devices } from "@playwright/test";

export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://saathi:saathi_local_dev@localhost:54329/saathi_e2e";
const PORT = 3100;
// E2E_BASE_URL targets an already-running server (e.g. the Docker stack) instead of starting one.
// It must point at a disposable database: the suite truncates E2E_DATABASE_URL.
const EXTERNAL = process.env.E2E_BASE_URL;
export const BASE_URL = EXTERNAL ?? `http://localhost:${PORT}`;

// Default: runs the production build (`npm run build` first) against a disposable saathi_e2e
// database, with AI keys forced empty so the keyless path is what gets tested.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: BASE_URL, trace: "retain-on-failure" },
  // PLAYWRIGHT_CHANNEL=msedge (or chrome) reuses an installed browser instead of Playwright's download.
  projects: [{ name: "mobile-chromium", use: { ...devices["Pixel 7"], channel: process.env.PLAYWRIGHT_CHANNEL || undefined } }],
  webServer: EXTERNAL ? undefined : {
    command: `node scripts/create-db.mjs && node scripts/migrate.mjs && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DATABASE_URL: E2E_DATABASE_URL, ANTHROPIC_API_KEY: "", SARVAM_API_KEY: "" },
  },
});
