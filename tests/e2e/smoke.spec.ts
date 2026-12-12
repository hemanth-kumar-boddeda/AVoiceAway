import { expect, test, type Browser } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

test.beforeAll(async () => {
  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  await resetDatabase(sql);
  await sql.end();
});

async function newPage(browser: Browser) {
  return (await browser.newContext()).newPage();
}

test("health reports database ok and both providers 'key not set'", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({
    status: "ok",
    db: "ok",
    providers: {
      sarvam: { configured: false, verified: false, label: "key not set" },
      anthropic: { configured: false, verified: false, label: "key not set" },
      gemini: { configured: false, verified: false, label: "key not set" },
      elevenlabs: { configured: false, verified: false, label: "key not set" },
    },
    llm: { provider: null, problem: "ANTHROPIC_API_KEY or GEMINI_API_KEY not set" },
    tts: { provider: null, problem: "ELEVENLABS_API_KEY or SARVAM_API_KEY not set" },
  });
});

test("landing renders without keys and says so", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Miles apart/ })).toBeVisible();
  // Pairing has its own page, and service status lives in the caregiver's settings, not on the first screen.
  await expect(page.getByTestId("pair-link")).toHaveAttribute("href", "/pair");
  await expect(page.getByTestId("provider-sarvam")).toHaveCount(0);
  await page.getByTestId("demo-sample").click();
  await expect(page).toHaveURL(/\/caregiver$/);
  await page.evaluate(() => (location.hash = "pair-heading")); // the Devices view
  await page.getByText("Advanced settings").click();
  await page.getByText("Service status").click();
  await expect(page.getByTestId("provider-sarvam")).toContainText("SARVAM_API_KEY not set");
  await expect(page.getByTestId("provider-anthropic")).toContainText("ANTHROPIC_API_KEY not set");
  await expect(page.getByTestId("provider-gemini")).toContainText("GEMINI_API_KEY not set");
});

test("demo → pair elder → consent gates caregiver view → code cannot be reused", async ({ browser }) => {
  const caregiver = await newPage(browser);
  await caregiver.goto("/");
  await caregiver.getByTestId("demo-sample").click();
  await expect(caregiver).toHaveURL(/\/caregiver$/);
  await expect(caregiver.getByRole("heading", { name: "Lakshmi (synthetic)" })).toBeVisible();
  await expect(caregiver.getByTestId("consent-pending")).toBeVisible();
  await expect(caregiver.getByTestId("medication-list")).toHaveCount(0);

  // The API enforces the same gate as the page.
  const blocked = await caregiver.request.get("/api/care/summary");
  expect(blocked.status()).toBe(403);
  expect((await blocked.json()).error.code).toBe("consent_required");

  // Keyless "Check connection" must report 'key not set', never 'verified'.
  await caregiver.evaluate(() => (location.hash = "pair-heading")); // the Devices view
  await caregiver.getByText("Advanced settings").click();
  await caregiver.getByRole("button", { name: "Check voice and conversation connections" }).click();
  await expect(caregiver.getByTestId("verify-result")).toContainText("Sarvam (speech): key not set");
  await expect(caregiver.getByTestId("verify-result")).toContainText("Claude (understanding): key not set");
  await expect(caregiver.getByTestId("verify-result")).toContainText("Gemini (understanding): key not set");
  await expect(caregiver.getByTestId("verify-result")).not.toContainText("verified");

  await caregiver.evaluate(() => (location.hash = "pair-heading")); // the Devices view
  await caregiver.getByRole("button", { name: /Pair Lakshmi/ }).click();
  const code = (await caregiver.getByTestId("invite-code-elder").textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  const elder = await newPage(browser);
  await elder.goto("/pair");
  await elder.getByLabel("Pairing code").fill(code.toLowerCase());
  await elder.getByRole("button", { name: "Pair this device" }).click();
  await expect(elder).toHaveURL(/\/elder$/);
  expect((await elder.request.post("/api/elder/setup", { headers: { origin: BASE_URL }, data: { onboarded: true } })).status()).toBe(200);
  await elder.reload();
  await expect(elder.getByRole("link", { name: "Call 112" })).toHaveAttribute("href", "tel:112");
  await expect(elder.getByRole("button", { name: "Talk" })).toBeDisabled();
  // The elder is told in plain words; which settings are missing is for the caregiver's Service status, not this screen (finale U2).
  await expect(elder.getByTestId("voice-status")).toContainText("Voice is not set up yet. For an emergency, use the red Call 112 button below.");
  await expect(elder.getByTestId("voice-status")).not.toContainText("API_KEY");
  // Typing cannot work without a conversation key, so it is not offered at all.
  await expect(elder.getByTestId("type-toggle")).toHaveCount(0);
  await expect(elder.getByLabel("Or type a message")).toBeHidden();

  // Even with no conversation key at all, a typed emergency gets the fixed 112 guidance (it never needed the model).
  const emergency = await elder.request.post("/api/voice/turn", { headers: { origin: BASE_URL, "idempotency-key": "keyless-urgent-1", "content-type": "application/json" }, data: { text: "I have chest pain" } });
  expect(emergency.status()).toBe(200);
  expect((await emergency.json()).reply).toMatch(/112/);

  // Keyless voice API: a clear 503 naming the missing key, and nothing stored.
  const keyless = await elder.request.post("/api/voice/turn", { headers: { origin: BASE_URL, "idempotency-key": "keyless-test-1", "content-type": "application/json" }, data: { text: "hello" } });
  expect(keyless.status()).toBe(503);
  expect((await keyless.json()).error).toEqual({ code: "provider_not_configured", message: "ANTHROPIC_API_KEY or GEMINI_API_KEY not set" });
  const keylessTts = await elder.request.get("/api/voice/tts?turn=11111111-1111-4111-8111-111111111111");
  expect(keylessTts.status()).toBe(404); // no key check before the lookup on purpose: approved emergency recordings play with no key

  // The verify check cannot succeed without keys, and must not turn "key not set" into "verified".
  const verify = await elder.request.post("/api/providers/verify", { headers: { origin: BASE_URL } });
  expect(verify.status()).toBe(200);
  const { providers } = await verify.json();
  expect(providers.sarvam).toEqual({ configured: false, verified: false, label: "key not set" });
  expect(providers.anthropic).toEqual({ configured: false, verified: false, label: "key not set" });
  expect(providers.gemini).toEqual({ configured: false, verified: false, label: "key not set" });
  await elder.goto("/elder/sharing");
  await expect(elder.getByTestId("consent-state")).toHaveText("You are not sharing yet.");

  await elder.getByRole("button", { name: "Yes, share with my family" }).click();
  await expect(elder.getByTestId("consent-state")).toHaveText("You are sharing with your family.");

  await caregiver.reload();
  await expect(caregiver.getByTestId("medication-list")).toContainText("Amlodipine (synthetic)");
  await expect(caregiver.getByTestId("medication-list")).toContainText("BP tablet");

  const intruder = await newPage(browser);
  await intruder.goto("/pair");
  await intruder.getByLabel("Pairing code").fill(code);
  await intruder.getByRole("button", { name: "Pair this device" }).click();
  await expect(intruder.getByRole("alert").filter({ hasText: "not valid" })).toBeVisible();
  await expect(intruder).toHaveURL(/\/pair$/);

  // An elder session cannot reach caregiver-only APIs.
  const forbidden = await elder.request.post("/api/invites", {
    data: { role: "caregiver" },
    headers: { origin: BASE_URL },
  });
  expect(forbidden.status()).toBe(403);

  // Revoking consent closes the caregiver view again.
  await elder.goto("/elder/sharing");
  await elder.getByRole("button", { name: "Stop sharing with my family" }).click();
  await expect(elder.getByTestId("consent-state")).toHaveText("You are not sharing yet.");
  await caregiver.reload();
  await expect(caregiver.getByTestId("consent-pending")).toBeVisible();
});

test("cross-site POST is rejected", async ({ request }) => {
  const res = await request.post("/api/demo", { headers: { origin: "https://evil.example" } });
  expect(res.status()).toBe(403);
});
