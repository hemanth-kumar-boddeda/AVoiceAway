import { expect, test, type Browser } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL, VOICE_UI_BASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.afterAll(async () => {
  await sql.end();
});

async function pair(browser: Browser, consent: boolean, onboarded = true) {
  await resetDatabase(sql);
  const caregiverCtx = await browser.newContext();
  expect((await caregiverCtx.request.post(`${BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const { code } = await (await caregiverCtx.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const elderCtx = await browser.newContext({ viewport: { width: 360, height: 640 } });
  expect((await elderCtx.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);
  if (consent) expect((await elderCtx.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: true } })).status()).toBe(200);
  if (onboarded) expect((await elderCtx.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true } })).status()).toBe(200);
  // The voice-UI server shares the database, so the same cookie works there (placeholder keys, so the Talk button is enabled).
  const cookies = await elderCtx.cookies();
  await elderCtx.addCookies(cookies.map((c) => ({ ...c, domain: "localhost" })));
  return { caregiverCtx, elderCtx };
}

const inViewport = async (page: import("@playwright/test").Page, testid: string | null, role?: { name: string }) => {
  const el = testid ? page.getByTestId(testid) : page.getByRole("link", role);
  const box = await el.boundingBox();
  const vp = page.viewportSize()!;
  expect(box, "element has a box").not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);
  return box!;
};

test("Call 112 and the alert button are on screen at 360x640 without scrolling, and stay there after scrolling", async ({ browser }) => {
  const { elderCtx } = await pair(browser, true);
  const page = await elderCtx.newPage();
  await page.goto(`${BASE_URL}/elder`);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const call = await inViewport(page, null, { name: "Call 112" });
  const sos = await inViewport(page, "sos");
  // Large touch targets (at least 48 px, WCAG 2.2 and the usual elder-friendly floor).
  expect(call.height).toBeGreaterThanOrEqual(48);
  expect(sos.height).toBeGreaterThanOrEqual(48);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await inViewport(page, null, { name: "Call 112" });
  await inViewport(page, "sos");
  await expect(page.getByRole("link", { name: "Call 112" })).toHaveAttribute("href", "tel:112");
  // The page never needs sideways scrolling on a small phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("the orb draws with WebGL when the browser has it, and falls back to a CSS orb when it does not", async ({ browser }) => {
  const { elderCtx } = await pair(browser, true);
  const page = await elderCtx.newPage();
  await page.goto(`${VOICE_UI_BASE_URL}/elder`);
  const hasWebgl = await page.evaluate(() => Boolean(document.createElement("canvas").getContext("webgl")));
  if (hasWebgl) {
    await expect(page.getByTestId("orb")).toHaveAttribute("data-renderer", "webgl");
    await expect(page.getByTestId("orb-canvas")).toBeVisible();
  } else {
    await expect(page.getByTestId("orb-fallback")).toBeVisible();
  }

  // Force "no WebGL": the same page must still show a working orb and a working Talk button.
  const noGl = await elderCtx.newPage();
  await noGl.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await noGl.goto(`${VOICE_UI_BASE_URL}/elder`);
  await expect(noGl.getByTestId("orb")).toHaveAttribute("data-renderer", "css");
  await expect(noGl.getByTestId("orb-fallback")).toBeVisible();
  await expect(noGl.getByTestId("orb-canvas")).toHaveCount(0);
  await expect(noGl.getByRole("button", { name: "Talk" })).toBeEnabled();
});

test("the orb follows the real listening state, and reduced motion stops all orb animation", async ({ browser }) => {
  const { elderCtx } = await pair(browser, true);
  const page = await elderCtx.newPage();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null; // the CSS orb is where animation could exist
  });
  await page.goto(`${VOICE_UI_BASE_URL}/elder`);
  const orb = page.getByTestId("orb");
  await expect(orb).toHaveAttribute("data-state", "idle");
  await expect(orb).toHaveAttribute("data-reduced-motion", "true");
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(orb).toHaveAttribute("data-state", "listening");
  await expect(page.getByTestId("voice-status")).toContainText("Listening");
  expect(await page.getByTestId("orb-fallback").evaluate((e) => getComputedStyle(e).animationName)).toBe("none");
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(orb).toHaveAttribute("data-state", "idle");
});

test("onboarding is optional, saves each choice, asks for the microphone, and cannot fake a voice sample", async ({ browser }) => {
  const { elderCtx } = await pair(browser, false, false);
  const page = await elderCtx.newPage();
  await page.goto(`${BASE_URL}/elder?form=1`);
  await expect(page.getByTestId("onboarding")).toBeVisible();
  // The emergency row is usable while it is open.
  await expect(page.getByTestId("sos")).toBeVisible();
  await page.getByTestId("ob-start").click();
  await page.getByTestId("ob-lang-hi-IN").click();
  await expect(page.getByTestId("ob-lang-hi-IN")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("ob-next").click();
  await page.getByTestId("ob-voice-male").click();
  await expect(page.getByTestId("ob-voice-male")).toHaveAttribute("aria-pressed", "true");
  // No voice service is configured here, so the sample must report that, not pretend to play.
  await page.getByTestId("ob-hear-male").click();
  await expect(page.getByTestId("ob-note")).toBeVisible();
  await page.getByTestId("ob-next").click();
  await page.getByTestId("ob-mic-allow").click();
  await expect(page.getByTestId("ob-mic-state")).toBeVisible();
  await page.getByTestId("ob-next").click();
  await page.getByTestId("ob-address-amma").click();
  await page.getByTestId("ob-next").click();
  await page.getByTestId("ob-share-yes").click();
  await expect(page.getByTestId("ob-share-yes")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("ob-done").click();
  await expect(page.getByTestId("onboarding")).toHaveCount(0);

  expect(await (await elderCtx.request.get(`${BASE_URL}/api/elder/setup`)).json()).toEqual({ language: "hi-IN", onboarded: true, name: null, languageChosen: true });
  await page.goto(`${BASE_URL}/elder/voice`);
  await expect(page.getByTestId("voice-male")).toBeChecked();
  await expect(page.getByTestId("address-amma")).toBeChecked();
  await page.goto(`${BASE_URL}/elder/sharing`);
  await expect(page.getByTestId("consent-state")).toContainText("आप परिवार के साथ साझा कर रहे हैं");
  // The disclosure about reminders is on the elder screen.
  // The language chosen in setup (Hindi) rewrote the screen, including the reminder disclosure.
  await page.goto(`${BASE_URL}/elder/settings`);
  await expect(page.getByTestId("reminder-disclosure")).toContainText("याद दिलाना तभी दिखता है जब यह पेज आपके फ़ोन पर खुला हो");
  // Setup endpoints are for the elder only, and bad input is refused.
  expect((await elderCtx.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { language: "fr-FR" } })).status()).toBe(400);
  expect((await elderCtx.request.get(`${BASE_URL}/api/voice/sample?voice=robot`)).status()).toBe(400);
});

test("skipping onboarding closes it for good, and the caregiver sees the reminder disclosure", async ({ browser }) => {
  const { elderCtx, caregiverCtx } = await pair(browser, true, false);
  const page = await elderCtx.newPage();
  await page.goto(`${BASE_URL}/elder?form=1`);
  await page.getByTestId("ob-skip").click();
  await expect(page.getByTestId("onboarding")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("onboarding")).toHaveCount(0);

  const caregiver = await caregiverCtx.newPage();
  await caregiver.goto(`${BASE_URL}/caregiver`);
  await expect(caregiver.getByTestId("reminder-disclosure")).toContainText("only while AVoiceAway is open");
  // The caregiver cannot reach the elder's setup or voice samples.
  expect((await caregiverCtx.request.get(`${BASE_URL}/api/elder/setup`)).status()).toBe(403);
  expect((await caregiverCtx.request.get(`${BASE_URL}/api/voice/sample?voice=female`)).status()).toBe(403);
});
