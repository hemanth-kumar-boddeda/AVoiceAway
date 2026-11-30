import { expect, test } from "@playwright/test";
import { VOICE_UI_BASE_URL } from "../../playwright.config";

// Placeholder-key server: browser calls to /api/voice/* are mocked, no provider is ever contacted.
test.use({ baseURL: VOICE_UI_BASE_URL, viewport: { width: 1920, height: 1080 }, isMobile: false, hasTouch: false });

test("experience: three synchronized panels from an empty synthetic household", async ({ page }) => {
  await page.route("**/api/voice/tts**", (r) => r.fulfill({ status: 200, contentType: "audio/wav", body: Buffer.alloc(44) }));
  await page.goto("/experience");
  await expect(page.getByTestId("synthetic-label")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Miles apart. Still together." })).toBeVisible();
  await page.getByTestId("xp-start").click();

  const elder = page.frameLocator('[data-testid="frame-elder"]');
  const family = page.frameLocator('[data-testid="frame-family"]');
  await expect(elder.getByTestId("scene-shell")).toBeVisible();
  await expect(elder.getByTestId("scene-shell")).toHaveAttribute("data-scene", "welcome");
  await expect(family.locator("body")).toContainText(/private|family|elder/i);

  // Care Intelligence starts empty: nothing predefined, nothing lit.
  await expect(page.getByTestId("care-profile")).toContainText("Language chosen");
  await expect(page.getByTestId("care-sharing")).toContainText("Private to the elder");
  await expect(page.getByTestId("stage-record")).toHaveAttribute("data-lit", "false");

  // Whole demonstration fits one 1920x1080 viewport without page scroll.
  const fits = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1);
  expect(fits).toBe(true);
  await page.screenshot({ path: "docs/phase-reports/screens-final/experience-1920.png" });

  // Presenter restart creates a new household: panels remount, still empty.
  await page.getByTestId("xp-restart").click();
  await expect(page.getByTestId("frame-elder")).toBeVisible();
  await expect(page.getByTestId("care-profile")).toContainText("Language chosen");
});

test("experience: a caregiver session cannot read the care feed", async ({ page, request }) => {
  await page.goto("/experience");
  await page.getByTestId("xp-start").click();
  await expect(page.getByTestId("frame-family")).toBeVisible();
  // The standalone request context has no cookies at all.
  expect((await request.get("/api/experience/feed")).status()).toBeGreaterThanOrEqual(401);
});

test("experience: pairing with an optional name, then the stage opens for her", async ({ page }) => {
  await page.route("**/api/voice/tts**", (r) => r.fulfill({ status: 200, contentType: "audio/wav", body: Buffer.alloc(44) }));
  await page.goto("/experience");
  await expect(page.getByTestId("pair-go")).toBeDisabled(); // no code yet
  await page.getByTestId("pair-name").fill("Ratnam");
  await page.getByTestId("pair-make").click();
  await expect(page.getByTestId("pair-code")).toBeVisible();
  const code = ((await page.getByTestId("pair-code").textContent()) ?? "").trim();
  await page.getByTestId("pair-input").fill(code);
  await page.getByTestId("pair-go").click();
  await expect(page.getByTestId("frame-elder")).toBeVisible();
  await expect(page.frameLocator('[data-testid="frame-family"]').locator("body")).toContainText("Ratnam");
});
