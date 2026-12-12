import { expect, test, type Browser } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

// Caregiver views, the immediate SOS banner and readable alert cards in dark mode. Synthetic household, no provider, SMS or call.
const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.afterAll(async () => { await sql.end(); });

async function household(browser: Browser) {
  await resetDatabase(sql);
  const cg = await browser.newContext({ viewport: { width: 390, height: 844 } });
  expect((await cg.request.post(`${BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const { code } = await (await cg.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const el = await browser.newContext({ viewport: { width: 390, height: 844 } });
  expect((await el.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);
  expect((await el.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: true } })).status()).toBe(200);
  expect((await el.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true } })).status()).toBe(200);
  return { cg, el };
}

test("each caregiver destination is its own view", async ({ browser }) => {
  const { cg } = await household(browser);
  const page = await cg.newPage();
  await page.goto(`${BASE_URL}/caregiver`);
  await expect(page.getByTestId("summary")).toBeVisible();
  await expect(page.getByTestId("phone-details")).toBeHidden();
  for (const [hash, shown, hidden] of [["alerts-heading", "phone-details", "summary"], ["meds-heading", "medication-list", "phone-details"], ["sharing-heading", "sharing-panel", "summary"], ["pair-heading", "advanced-settings", "sharing-panel"]] as const) {
    await page.evaluate((h) => (location.hash = h), hash);
    await expect(page.locator(`[data-testid="${shown}"], [data-testid="no-alerts"]`).first()).toBeAttached();
    await expect(page.getByTestId(hidden)).toBeHidden();
  }
});

test("an SOS shows at once in every view, and its card is readable in dark mode", async ({ browser }) => {
  const { cg, el } = await household(browser);
  const page = await cg.newPage();
  await page.goto(`${BASE_URL}/caregiver#pair-heading`);
  await expect(page.getByTestId("sos-banner")).toBeHidden();
  expect((await el.request.post(`${BASE_URL}/api/alerts`, { headers: origin })).status()).toBe(201);
  await expect(page.getByTestId("sos-banner")).toBeVisible({ timeout: 6000 }); // 2 s poll, not the 4 s of the alerts view
  await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
  const card = page.getByTestId("alert").first();
  await expect(card).toBeVisible();
  const [bg, fg] = await card.evaluate((e) => {
    const rgb = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number);
    const lum = ([r, g, b]: number[]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const bgImg = getComputedStyle(e).backgroundImage.match(/rgb[a]?\([^)]+\)/g)!; // the gradient's two stops: the card's lightest is the worst case
    return [Math.max(...bgImg.map((c) => lum(rgb(c)))), lum(rgb(getComputedStyle(e.querySelector("[data-testid=alert-title]")!).color))];
  });
  const ratio = (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});
