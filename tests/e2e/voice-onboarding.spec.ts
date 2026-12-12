import { expect, test, type Route } from "./fixtures";
import postgres from "postgres";
import { encodeWav16kMono } from "../../src/lib/wav";
import { E2E_DATABASE_URL, VOICE_UI_BASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";
import { FIRST_UTTERANCE_MS } from "./fake-mic";

// Spoken setup in the browser, against a FAKE microphone and MOCKED /api/voice/* responses: after ONE tap, the question is spoken,
// the microphone opens by itself for the answer, and nothing is typed or tapped again. It verifies the client flow, not Sarvam.
test.skip(!!process.env.E2E_BASE_URL, "needs the placeholder-key server started by Playwright");
test.use({ baseURL: VOICE_UI_BASE_URL });

test.beforeEach(async () => {
  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  await resetDatabase(sql);
  await sql.end();
});

const origin = { origin: VOICE_UI_BASE_URL };
const silence = Buffer.from(encodeWav16kMono(new Float32Array(3200), 16_000));
const json = (route: Route, body: unknown) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
const QUESTION = "Hello! I'm A Voice Away, an AI. How are you?";

test("setup starts with one tap, asks aloud, then listens for the answer on its own, with the form one link away", async ({ page, browser }) => {
  const caregiver = await (await browser.newContext()).newPage();
  expect((await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const { code } = await (await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  expect((await page.request.post(`${VOICE_UI_BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);
  await page.request.post(`${VOICE_UI_BASE_URL}/api/elder/setup`, { headers: origin, data: { language: "en-IN" } });

  let started = 0;
  let spoken = "";
  await page.route("**/api/voice/onboarding", (route) => (started++, json(route, { active: true, turnId: "22222222-2222-4222-8222-222222222222", text: QUESTION, language: "en-IN" })));
  await page.route("**/api/voice/tts**", (route) => ((spoken = route.request().url()), route.fulfill({ status: 200, contentType: "audio/wav", body: silence })));
  const uploads: string[] = [];
  await page.route("**/api/voice/turn", (route) => {
    uploads.push(route.request().headers()["idempotency-key"] ?? "");
    return json(route, {
      status: "ok",
      turnId: "33333333-3333-4333-8333-333333333333",
      transcript: "I am fine",
      reply: "Oh, that's good to hear.",
      language: "en-IN",
      replyLanguage: "en-IN",
      care: null,
      control: null,
      replayed: false,
      latencyMs: {},
    });
  });

  await page.goto("/elder");
  await expect(page.getByTestId("setup-form-link")).toBeVisible(); // the form is a quiet alternative, not the default
  await expect(page.getByTestId("onboarding")).toHaveCount(0);
  await page.getByRole("button", { name: "Talk" }).click();

  await expect.poll(() => started).toBe(1);
  await expect.poll(() => spoken).toContain("turn=22222222");
  // The fake microphone then "speaks" the answer; the page sends it by itself and shows the next question.
  await expect(page.getByTestId("reply")).toContainText("good to hear", { timeout: FIRST_UTTERANCE_MS });
  expect(uploads.length).toBeGreaterThanOrEqual(1);
});

test("the form fallback is still there for a family member who prefers it", async ({ page, browser }) => {
  const caregiver = await (await browser.newContext()).newPage();
  await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/demo`, { headers: origin });
  const { code } = await (await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  await page.request.post(`${VOICE_UI_BASE_URL}/api/pair`, { headers: origin, data: { code } });
  await page.goto("/elder");
  await page.getByTestId("pick-en-IN").click(); // first run: the language picker comes before setup
  await page.getByTestId("setup-form-link").click();
  await expect(page).toHaveURL(/form=1/);
  await expect(page.getByTestId("onboarding")).toBeVisible();
});
