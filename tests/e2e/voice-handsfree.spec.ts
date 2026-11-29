import { expect, test, type Page, type Route } from "@playwright/test";
import postgres from "postgres";
import { encodeWav16kMono } from "../../src/lib/wav";
import { E2E_DATABASE_URL, VOICE_UI_BASE_URL } from "../../playwright.config";

// Continuous hands-free conversation in the browser, against Chromium's FAKE microphone (a looping recorded-speech fixture) and
// MOCKED /api/voice/* responses. It proves the client loop (listen, detect the end of speech, send, speak, listen again) and that the
// picture follows measured audio. It does not test Sarvam, and it is not a real-microphone test; that is a separate, manual check.
test.skip(!!process.env.E2E_BASE_URL, "needs the placeholder-key server started by Playwright");
test.use({ baseURL: VOICE_UI_BASE_URL });

test.beforeEach(async () => {
  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  await sql`truncate households, rate_limits restart identity cascade`;
  await sql.end();
});

const origin = { origin: VOICE_UI_BASE_URL };
const silence = Buffer.from(encodeWav16kMono(new Float32Array(3200), 16_000));
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

async function pairedElder(page: Page, browser: import("@playwright/test").Browser) {
  const caregiver = await (await browser.newContext()).newPage();
  await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/demo`, { headers: origin });
  const { code } = await (await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  await page.request.post(`${VOICE_UI_BASE_URL}/api/pair`, { headers: origin, data: { code } });
  await page.request.post(`${VOICE_UI_BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true } });
  await page.goto("/elder");
}

const turnBody = (n: number) => ({ status: "ok", turnId: `44444444-4444-4444-8444-${String(n).padStart(12, "0")}`, transcript: `utterance ${n}`, reply: `Reply ${n}`, language: "en-IN", replyLanguage: "en-IN", care: null, control: null, replayed: false, latencyMs: {} });

test("six turns in a row after ONE tap: no further tap, typing or navigation", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await pairedElder(page, browser);
  let turns = 0;
  await page.route("**/api/voice/turn", (route) => json(route, turnBody(++turns)));
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silence }));
  let clicks = 0;
  await page.exposeFunction("__count", () => clicks++);
  await page.evaluate(() => document.addEventListener("click", () => (window as unknown as { __count: () => void }).__count(), true));

  await page.getByRole("button", { name: "Talk" }).click();
  await expect.poll(() => turns, { timeout: 90_000 }).toBeGreaterThanOrEqual(6);
  await expect(page.getByTestId("reply")).toContainText(/Reply \d/);
  expect(clicks).toBe(1);
});

test("the bars move with measured microphone level, the orb shows a distinct thinking state, and the bars settle while thinking", async ({ page, browser }) => {
  test.setTimeout(60_000);
  await pairedElder(page, browser);
  await page.route("**/api/voice/turn", async (route) => {
    await new Promise((r) => setTimeout(r, 4000)); // keeps the page in "thinking" so that state can be checked
    return json(route, turnBody(1));
  });
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silence }));
  await page.getByRole("button", { name: "Talk" }).click();
  const scales = async () => page.getByTestId("wavebars").evaluate((el) => Array.from(el.children).map((c) => Number(/scaleY\(([\d.]+)\)/.exec((c as HTMLElement).style.transform)?.[1] ?? 0)));
  const seen: number[] = [];
  const orb = page.getByTestId("orb");
  let thinking = false;
  for (let i = 0; i < 200 && !thinking; i++) {
    seen.push(Math.max(...(await scales())));
    thinking = (await orb.getAttribute("data-state")) === "thinking";
    await page.waitForTimeout(100);
  }
  expect(thinking, "the orb reaches the distinct thinking state after speech is sent").toBe(true);
  expect(Math.max(...seen)).toBeGreaterThan(0.3); // speech lifted the bars
  expect(Math.min(...seen)).toBeLessThan(0.2); // quiet before it did not
  await page.waitForTimeout(600);
  expect(Math.max(...(await scales()))).toBeLessThan(0.2); // nothing is being measured while thinking, so the bars settle
});

test("with reduced motion the bars stay still while the session still works", async ({ page, browser }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await pairedElder(page, browser);
  await page.route("**/api/voice/turn", (route) => json(route, turnBody(1)));
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silence }));
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("reply")).toContainText("Reply 1");
  const values = new Set<string>();
  for (let i = 0; i < 10; i++) {
    values.add(await page.getByTestId("wavebars").evaluate((el) => Array.from(el.children).map((c) => (c as HTMLElement).style.transform).join("|")));
    await page.waitForTimeout(100);
  }
  expect(values.size).toBe(1);
});

// The orb and bars during the ASSISTANT's reply follow the measured level of the audio being played (a Web Audio analyser on the
// playback element), not a canned animation: the same screen and the same looping fake microphone, but one reply is silence and one
// is real speech, and only the speech lifts the bars while the orb is in the speaking state.
async function peakWhileSpeaking(page: Page, browser: import("@playwright/test").Browser, wav: Buffer) {
  await pairedElder(page, browser);
  await page.route("**/api/voice/turn", (route) => json(route, turnBody(1)));
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: wav }));
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("orb")).toHaveAttribute("data-state", "speaking", { timeout: 30_000 });
  const seen: number[] = [];
  for (let i = 0; i < 25; i++) {
    // State and bars are read in ONE step, and only samples taken while the orb says "speaking" count: the instant after an
    // interruption the bars legitimately show the microphone again.
    const sample = await page.evaluate(() => {
      const state = document.querySelector('[data-testid="orb"]')?.getAttribute("data-state");
      const bars = Array.from(document.querySelector('[data-testid="wavebars"]')?.children ?? []).map((c) => Number(/scaleY\(([\d.]+)\)/.exec((c as HTMLElement).style.transform)?.[1] ?? 0));
      return { state, v: Math.max(...bars) };
    });
    if (sample.state === "speaking") seen.push(sample.v);
    await page.waitForTimeout(100);
  }
  // The second-highest sample: one frame at the very switch to listening (React updates the label a frame after the audio source switches) is not playback.
  return [...seen].sort((a, b) => b - a)[1] ?? 0;
}

test("while the assistant speaks, a silent reply leaves the bars flat", async ({ page, browser }) => {
  test.setTimeout(90_000);
  expect(await peakWhileSpeaking(page, browser, Buffer.from(encodeWav16kMono(new Float32Array(16_000 * 6), 16_000)))).toBeLessThan(0.2);
});

test("while the assistant speaks, a spoken reply lifts the bars from the playback analyser", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const { readFileSync } = await import("node:fs");
  expect(await peakWhileSpeaking(page, browser, readFileSync("tests/fixtures/fake-speech.wav"))).toBeGreaterThan(0.3);
});
