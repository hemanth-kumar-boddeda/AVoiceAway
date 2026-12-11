import { expect, test, type Page } from "./fixtures";
import postgres from "postgres";
import { E2E_DATABASE_URL, VOICE_UI_BASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

// Keyboard, scaling, target-size and emergency-visibility checks on the elder screens (placeholder-key server, no provider is called).
test.skip(!!process.env.E2E_BASE_URL, "needs the placeholder-key server started by Playwright");
test.use({ baseURL: VOICE_UI_BASE_URL });
test.beforeEach(async () => {
  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  await resetDatabase(sql);
  await sql.end();
});
const origin = { origin: VOICE_UI_BASE_URL };

async function elderPage(page: Page, browser: import("@playwright/test").Browser) {
  const caregiver = await (await browser.newContext()).newPage();
  await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/demo`, { headers: origin });
  const { code } = await (await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  await page.request.post(`${VOICE_UI_BASE_URL}/api/pair`, { headers: origin, data: { code } });
  await page.request.post(`${VOICE_UI_BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true } });
  await page.goto("/elder");
  await expect(page.getByRole("button", { name: "Talk" })).toBeEnabled();
}

test("keyboard only: Talk is reachable with a visible focus ring, and Escape stops listening", async ({ page, browser }) => {
  await elderPage(page, browser);
  await page.getByRole("button", { name: "Talk" }).focus();
  const ring = await page.getByRole("button", { name: "Talk" }).evaluate((el) => {
    const c = getComputedStyle(el);
    return c.outlineStyle !== "none" && parseFloat(c.outlineWidth) >= 2;
  });
  expect(ring).toBe(true);
  await page.keyboard.press("Enter");
  // The fake microphone plays speech at once, so "Listening" can last under a poll interval before "I can hear you" / "thinking" (v6: this
  // raced under load). What matters is that the keyboard started a session; any live state proves it, and Escape must then end it.
  await expect(page.getByTestId("voice-status")).toContainText(/Listening|I can hear you|thinking/);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("voice-status")).toContainText(/Tap Talk/);
  await expect(page.getByTestId("reply")).toHaveCount(0);
});

test("every control on the elder home is at least 44px and Call 112 stays on screen at 200% text", async ({ page, browser }) => {
  await elderPage(page, browser);
  for (const scale of [1, 2]) {
    await page.evaluate((s) => (document.documentElement.style.fontSize = `${16 * s}px`), scale);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll("button, a[href], input, summary")]
        .filter((el) => (el as HTMLElement).offsetParent !== null)
        .map((el) => ({ n: (el.textContent || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 30), h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width }))
        .filter((r) => r.h < 44 && r.w < 44),
    );
    expect(small, `controls under 44px at ${scale * 100}%`).toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `sideways scroll at ${scale * 100}%`).toBeLessThanOrEqual(1);
    const call = page.getByRole("link", { name: "Call 112" });
    await expect(call).toBeInViewport();
    await expect(page.getByRole("button", { name: "Alert my family" })).toBeInViewport();
  }
});

test("the page has one h1-level landmark structure and labelled live status", async ({ page, browser }) => {
  await elderPage(page, browser);
  await expect(page.getByTestId("voice-status")).toHaveAttribute("role", "status");
  await expect(page.locator("main")).toHaveCount(1);
  await expect(page.locator("h1")).toHaveCount(1);
});
