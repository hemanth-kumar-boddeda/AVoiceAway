import { expect, test, type Page, type Route } from "./fixtures";
import { encodeWav16kMono } from "../../src/lib/wav";
import postgres from "postgres";
import { E2E_DATABASE_URL, VOICE_UI_BASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

// The hands-free session lives in the elder layout: spoken navigation changes screen WITHOUT ending listening and without a second tap.
// Fake microphone + mocked /api/voice/*; no provider is contacted.
test.skip(!!process.env.E2E_BASE_URL, "needs the placeholder-key server started by Playwright");
test.use({ baseURL: VOICE_UI_BASE_URL });

test.beforeEach(async () => {
  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  await resetDatabase(sql);
  await sql.end();
});
const origin = { origin: VOICE_UI_BASE_URL };
const silence = Buffer.from(encodeWav16kMono(new Float32Array(3200), 16_000));
const turn = (extra: object) => ({ status: "ok", turnId: "11111111-1111-4111-8111-111111111111", transcript: "open my day", reply: "Opening My Day.", language: "en-IN", replayed: false, latencyMs: {}, ...extra });
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

async function elderPage(page: Page, browser: import("@playwright/test").Browser) {
  const caregiver = await (await browser.newContext()).newPage();
  expect((await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const { code } = await (await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  expect((await page.request.post(`${VOICE_UI_BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);
  expect((await page.request.post(`${VOICE_UI_BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true } })).status()).toBe(200);
  await page.addInitScript(() => {
    const w = window as unknown as { __gum: number };
    w.__gum = 0;
    const md = navigator.mediaDevices;
    const orig = md.getUserMedia.bind(md);
    md.getUserMedia = (c) => (w.__gum++, orig(c));
  });
  await page.goto("/elder");
  await expect(page.getByRole("button", { name: "Talk" }).first()).toBeEnabled();
}

test("spoken navigation keeps the session: strip with Stop on My Day, no second microphone request, then 'go back' returns to Talk", async ({ page, browser }) => {
  await elderPage(page, browser);
  let n = 0;
  await page.route("**/api/voice/turn", (route) => {
    n += 1;
    return json(route, n === 1 ? turn({ ui: { kind: "navigate", to: "day" } }) : n === 2 ? turn({ transcript: "go back", reply: "Going back.", ui: { kind: "navigate", to: "back" } }) : turn({ ui: null, reply: "Fine." }));
  });
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silence }));

  await page.getByTestId("talk").click();
  await expect(page).toHaveURL(/\/elder\/day$/, { timeout: 20_000 });
  const strip = page.getByTestId("voice-strip");
  await expect(strip).toBeVisible();
  await expect(page.getByTestId("nav-day")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("emergency-bar").or(page.locator(".emergency-bar"))).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __gum: number }).__gum)).toBe(1);

  // Still listening on this screen: the next spoken turn ("go back") is heard here and takes us back to Talk.
  await expect(page).toHaveURL(/\/elder$/, { timeout: 30_000 });
  await expect(page.getByTestId("voice-strip")).toHaveCount(0); // Talk shows the full panel instead
  await expect(page.getByTestId("talk")).toHaveAttribute("data-session", "on");
  expect(await page.evaluate(() => (window as unknown as { __gum: number }).__gum)).toBe(1);
});

test("Stop on another screen ends the session; bottom navigation marks the current screen", async ({ page, browser }) => {
  await elderPage(page, browser);
  await page.route("**/api/voice/turn", (route) => json(route, turn({ ui: { kind: "navigate", to: "more" } })));
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silence }));
  await expect(page.getByTestId("nav-talk")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("talk").click();
  await expect(page).toHaveURL(/\/elder\/more$/, { timeout: 20_000 });
  await expect(page.getByTestId("nav-more")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("voice-strip-stop").click();
  await expect(page.getByTestId("voice-strip")).toHaveCount(0);
  await page.getByTestId("nav-talk").click();
  await expect(page.getByTestId("talk")).toHaveAttribute("data-session", "off");
});
