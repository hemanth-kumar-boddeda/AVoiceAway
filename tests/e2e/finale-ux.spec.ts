import { expect, test, type Browser, type Page } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

// Finale UI batches U2 and U3: page language for screen readers, plain elder messages, the SOS confirmation and failure path,
// keyboard order, the caregiver dashboard order and the projector page. Synthetic household, keyless server, no provider calls.
const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.afterAll(async () => {
  await sql.end();
});

async function household(browser: Browser, width = 390, height = 844) {
  await resetDatabase(sql);
  const cg = await browser.newContext({ viewport: { width, height } });
  expect((await cg.request.post(`${BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const { code } = await (await cg.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const el = await browser.newContext({ viewport: { width, height } });
  expect((await el.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);
  expect((await el.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: true } })).status()).toBe(200);
  expect((await el.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true } })).status()).toBe(200);
  return { cg, el };
}

/** Presses Tab until `done` matches the focused element, recording what was focused on the way. */
async function tabTo(page: Page, done: (id: string) => boolean, max = 40) {
  const seen: string[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const id = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a) return "";
      return a.dataset.testid ?? (a.getAttribute("href") === "tel:112" ? "call112" : a.className.split(" ")[0] || a.tagName.toLowerCase());
    });
    seen.push(id);
    if (done(id)) return seen;
  }
  return seen;
}

test("the elder's screens tell screen readers their real language; the caregiver's stay English", async ({ browser }) => {
  const { cg, el } = await household(browser);
  const elder = await el.newPage();
  await elder.goto(`${BASE_URL}/elder`);
  await expect(elder.locator("html")).toHaveAttribute("lang", "en-IN");
  // Language now lives in Settings (the elder's top bar no longer carries it).
  await elder.goto(`${BASE_URL}/elder/settings`);
  await elder.getByTestId("lang-te-IN").click();
  await expect(elder.locator("html")).toHaveAttribute("lang", "te-IN");
  await elder.goto(`${BASE_URL}/elder`);
  await expect(elder.locator("html")).toHaveAttribute("lang", "te-IN");
  await expect(elder.getByRole("heading", { level: 1 })).toContainText("నమస్కారం");
  expect((await el.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { language: "hi-IN" } })).status()).toBe(200);
  await elder.goto(`${BASE_URL}/elder`);
  await expect(elder.locator("html")).toHaveAttribute("lang", "hi-IN");
  await expect(elder.getByTestId("alert-section")).toHaveAttribute("aria-label", "आपातकाल");
  await expect(elder.locator(".demo-note")).toContainText("सिंथेटिक डेमो");
  await elder.goto(`${BASE_URL}/elder/more`);
  await expect(elder.locator("html")).toHaveAttribute("lang", "hi-IN");
  const caregiver = await cg.newPage();
  await caregiver.goto(`${BASE_URL}/caregiver`);
  await expect(caregiver.locator("html")).toHaveAttribute("lang", "en");
});

test("with no keys the elder sees plain words, no setting names, and no typing that could not work", async ({ browser }) => {
  const { el } = await household(browser);
  const elder = await el.newPage();
  await elder.goto(`${BASE_URL}/elder`);
  await expect(elder.getByTestId("voice-status")).toContainText("Voice is not set up yet.");
  await expect(elder.getByTestId("voice-status")).toContainText("112");
  const text = await elder.locator("body").innerText();
  expect(text).not.toMatch(/API_KEY|SARVAM|ANTHROPIC|GEMINI|\bnot set(?! up)/i);
  await expect(elder.getByTestId("type-toggle")).toHaveCount(0);
  await expect(elder.locator("#typed-form")).toBeHidden();
});

test("SOS by keyboard: focus starts on No, Yes is the filled red action, and focus returns to the alert button", async ({ browser }) => {
  const { el } = await household(browser);
  const elder = await el.newPage();
  await elder.goto(`${BASE_URL}/elder`);
  await elder.locator("body").click({ position: { x: 5, y: 5 } });
  const order = await tabTo(elder, (id) => id === "sos");
  // Everything an elder needs is reachable in reading order: language, menu, the conversation, then Call 112 and the alert button.
  expect(order).toContain("menu-link");
  expect(order.indexOf("call112")).toBeGreaterThan(order.indexOf("menu-link"));
  expect(order.at(-1)).toBe("sos");
  const red = await elder.locator("a[href='tel:112']").evaluate((a) => getComputedStyle(a).backgroundColor);
  await elder.keyboard.press("Enter");
  await expect(elder.getByTestId("sos-confirm")).toBeVisible();
  await expect(elder.getByRole("button", { name: "No", exact: true })).toBeFocused();
  expect(await elder.getByTestId("sos-yes").evaluate((b) => getComputedStyle(b).backgroundColor)).toBe(red);
  await elder.keyboard.press("Enter"); // "No"
  await expect(elder.getByTestId("sos-confirm")).toHaveCount(0);
  await expect(elder.getByTestId("sos")).toBeFocused();
  expect(await sql`select count(*)::int as n from alerts`).toEqual([{ n: 0 }]);
});

test("a failed alert is never shown beside an older calm 'seen' line or the calm picture", async ({ browser }) => {
  const { cg, el } = await household(browser);
  // An earlier alert that the family already acknowledged.
  const raised = await el.request.post(`${BASE_URL}/api/alerts`, { headers: origin });
  expect(raised.status()).toBe(201);
  const { alertId } = await raised.json();
  expect((await cg.request.post(`${BASE_URL}/api/alerts/${alertId}/ack`, { headers: origin })).status()).toBe(200);
  const elder = await el.newPage();
  await elder.goto(`${BASE_URL}/elder`);
  await expect(elder.getByTestId("alert-status")).toContainText("has seen the alert");
  await expect(elder.getByTestId("scene-shell")).toHaveAttribute("data-scene", "connected");
  // Now a new alert cannot be sent (the server refuses it).
  await elder.route("**/api/alerts", (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, json: { error: { code: "internal", message: "x" } } }) : r.continue()));
  await elder.getByTestId("sos").click();
  await elder.getByTestId("sos-yes").click();
  await expect(elder.getByRole("alert").filter({ hasText: "Could not raise the alert" })).toBeVisible();
  await expect(elder.getByTestId("alert-status")).toHaveCount(0);
  await expect(elder.getByTestId("scene-shell")).toHaveAttribute("data-scene", "help");
  await elder.waitForTimeout(9000); // a later status poll must not bring the calm line or picture back
  await expect(elder.getByTestId("alert-status")).toHaveCount(0);
  await expect(elder.getByTestId("scene-shell")).toHaveAttribute("data-scene", "help");
});

test("caregiver: an active alert comes first, the day's status comes before the folded-away forms", async ({ browser }) => {
  const { cg, el } = await household(browser, 1440, 900);
  const caregiver = await cg.newPage();
  await caregiver.goto(`${BASE_URL}/caregiver`);
  await expect(caregiver.getByTestId("dashboard")).toBeVisible();
  const top = (id: string) => caregiver.getByTestId(id).evaluate((e) => e.getBoundingClientRect().top + window.scrollY);
  // Quiet day: the day at a glance is near the top, above the forms, which start folded.
  await expect(caregiver.getByTestId("complete-panel")).toBeHidden(); // forms live in their own view, not under the day
  expect(await top("dashboard")).toBeLessThan(500);
  await caregiver.evaluate(() => (location.hash = "sharing-heading"));
  await expect(caregiver.getByTestId("complete-details")).not.toHaveAttribute("open", "");
  // "Fill in what" now holds only the family-contact form (the medicine form moved to the Medicines view).
  await expect(caregiver.getByLabel("Phone, international format")).toBeHidden();
  await caregiver.getByText("Fill in what").click();
  await expect(caregiver.getByLabel("Phone, international format")).toBeVisible();
  // An open alert moves to the very top.
  expect((await el.request.post(`${BASE_URL}/api/alerts`, { headers: origin })).status()).toBe(201);
  await expect(caregiver.getByTestId("alert")).toBeVisible({ timeout: 10_000 });
  expect(await top("alerts-panel")).toBeLessThan(await top("dashboard"));
  // The medicine form lives in the Medicines view, folded behind "Add a medicine".
  await caregiver.getByRole("link", { name: "Medicines" }).first().click();
  await expect(caregiver.getByLabel("Medicine name")).toBeHidden();
  await caregiver.getByTestId("add-medicine").getByText("Add a medicine").click();
  await expect(caregiver.getByLabel("Medicine name")).toBeVisible();
});

test("projector: no empty presenter-camera box unless camera space is switched on; readable care lines at 1280x720", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, isMobile: false, hasTouch: false });
  const page = await ctx.newPage();
  await page.goto(`${BASE_URL}/experience`);
  const box = () => page.getByTestId("experience").evaluate((e) => getComputedStyle(e, "::after").display);
  await expect(page.getByTestId("xp-restart")).toBeVisible();
  await expect(page.getByTestId("xp-cam")).toHaveCount(0); // ordinary visitors never see camera controls
  await page.keyboard.press("c");
  expect(await box()).toBe("none");
  await page.goto(`${BASE_URL}/experience?cam=1`);
  await expect(page.getByTestId("xp-cam")).toHaveText(/Camera space: on/);
  expect(await box()).not.toBe("none");
  await page.getByTestId("xp-cam").click();
  expect(await box()).toBe("none");
  await page.getByTestId("xp-cam").click();
  expect(await box()).not.toBe("none");
  await page.keyboard.press("c");
  expect(await box()).toBe("none");
  // Care Intelligence line labels are at least 10 CSS px on the projector canvas after scaling.
  const px = await page.locator(".ci-line small").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize) * e.getBoundingClientRect().height / (e as HTMLElement).offsetHeight);
  expect(px).toBeGreaterThanOrEqual(10);
  // The page still fits one 1280x720 screen without scrolling.
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
