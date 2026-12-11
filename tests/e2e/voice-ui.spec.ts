import { expect, test, type Page, type Route } from "./fixtures";
import { encodeWav16kMono, parseWavInfo } from "../../src/lib/wav";
import postgres from "postgres";
import { E2E_DATABASE_URL, VOICE_UI_BASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

// Elder microphone client against a FAKE microphone (Chromium test tone) and MOCKED /api/voice/* responses.
// This verifies recording, WAV conversion, cancellation, retry and error display. It does not test Sarvam or Claude.
test.skip(!!process.env.E2E_BASE_URL, "needs the placeholder-key server started by Playwright");
test.use({ baseURL: VOICE_UI_BASE_URL });

test.beforeEach(async () => {
  // Each test creates its own demo household; clear the demo rate limit so a test run on its own never trips it.
  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  await resetDatabase(sql);
  await sql.end();
});
const origin = { origin: VOICE_UI_BASE_URL };
const silence = Buffer.from(encodeWav16kMono(new Float32Array(3200), 16_000));
const okTurn = { status: "ok", turnId: "11111111-1111-4111-8111-111111111111", transcript: "నేను బాగున్నాను", reply: "మంచిది అమ్మా.", language: "te-IN", replayed: false, latencyMs: {} };
const json = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function elderPage(page: Page, browser: import("@playwright/test").Browser) {
  const caregiver = await (await browser.newContext()).newPage();
  expect((await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const invite = await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } });
  const { code } = await invite.json();
  expect((await page.request.post(`${VOICE_UI_BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);
  expect((await page.request.post(`${VOICE_UI_BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true } })).status()).toBe(200);
  await page.goto("/elder");
  await expect(page.getByRole("button", { name: "Talk" })).toBeEnabled();
}

// Typing is the quiet second option: the form opens from "Type instead" and stays open.
async function typeIn(page: Page, text: string) {
  const toggle = page.getByTestId("type-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await page.getByLabel("Or type a message").fill(text);
}

test("fake mic → stop → uploads a 16 kHz mono WAV with an idempotency key → shows transcript and reply → fetches speech", async ({ page, browser }) => {
  await elderPage(page, browser);
  const uploads: { key: string | undefined; body: Buffer }[] = [];
  let ttsUrl = "";
  await page.route("**/api/voice/turn", (route) => {
    uploads.push({ key: route.request().headers()["idempotency-key"], body: route.request().postDataBuffer()! });
    return json(route, 200, okTurn);
  });
  await page.route("**/api/voice/tts**", (route) => {
    ttsUrl = route.request().url();
    return route.fulfill({ status: 200, contentType: "audio/wav", body: silence });
  });

  // One tap starts the session; the fake microphone then "speaks" and the page finds the end of the utterance by itself.
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("voice-status")).toContainText("Listening");

  await expect(page.getByTestId("reply")).toHaveText("మంచిది అమ్మా.");
  await expect(page.getByTestId("exchange")).toContainText("నేను బాగున్నాను");
  expect(uploads.length).toBeGreaterThanOrEqual(1);
  expect(uploads[0].key).toMatch(/^[0-9a-f-]{36}$/);
  const raw = uploads[0].body;
  const riff = raw.indexOf("RIFF");
  expect(riff).toBeGreaterThan(-1);
  const info = parseWavInfo(new Uint8Array(raw.subarray(riff)));
  expect(info).toMatchObject({ sampleRate: 16_000, channels: 1, bitsPerSample: 16 });
  expect(info.durationSeconds).toBeGreaterThan(0.5);
  await expect.poll(() => ttsUrl).toContain(`turn=${okTurn.turnId}`);
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByTestId("voice-status")).toContainText(/Tap Talk/);
});

test("a failed send shows a plain message (not the server's) and 'Try again' resends with the SAME idempotency key", async ({ page, browser }) => {
  await elderPage(page, browser);
  const keys: (string | undefined)[] = [];
  await page.route("**/api/voice/turn", (route) => {
    keys.push(route.request().headers()["idempotency-key"]);
    return keys.length === 1 ? json(route, 502, { error: { code: "provider_unavailable", message: "Sarvam is unavailable (503)." } }) : json(route, 200, okTurn);
  });
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silence }));

  await page.getByRole("button", { name: "Talk" }).click();
  // Plain words in the elder's language, never the server's provider text (finale U2).
  await expect(page.getByTestId("voice-error")).toContainText("AVoiceAway could not answer just now", { timeout: 15_000 });
  await expect(page.getByTestId("voice-error")).not.toContainText("Sarvam");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("reply")).toHaveText("మంచిది అమ్మా.");
  // v6 root cause: the microphone stays open (hands-free) and Chromium's fake mic LOOPS the 7 s fixture, so a fresh utterance can reach
  // the server every ~7 s. That is a new turn with a new key, not a retry. Stop listening first, then check the retry itself: the failed
  // request was sent exactly twice with one key, and every other request is a distinct utterance with its own key.
  await page.getByRole("button", { name: "Stop" }).click();
  expect(keys.length).toBeGreaterThanOrEqual(2);
  expect(keys[1]).toBe(keys[0]);
  expect(keys.filter((k) => k === keys[0])).toHaveLength(2);
  expect(new Set(keys).size).toBe(keys.length - 1);
});

test("Stop while thinking aborts the request and shows no reply", async ({ page, browser }) => {
  await elderPage(page, browser);
  let aborted = false;
  await page.route("**/api/voice/turn", async (route) => {
    await new Promise((r) => setTimeout(r, 3000));
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(okTurn) }).catch(() => (aborted = true));
  });
  page.on("requestfailed", (req) => req.url().includes("/api/voice/turn") && (aborted = true));

  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("voice-status")).toContainText("thinking", { timeout: 15_000 });
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.getByTestId("voice-status")).toContainText("Tap Talk");
  await page.waitForTimeout(3500);
  await expect(page.getByTestId("reply")).toHaveCount(0);
  await expect(page.getByTestId("voice-error")).toHaveCount(0);
  expect(aborted).toBe(true);
});

test("a blocked microphone explains what to do and typing still works", async ({ page, browser }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denied", "NotAllowedError"));
  });
  await elderPage(page, browser);
  await page.route("**/api/voice/turn", (route) => {
    expect(route.request().headers()["content-type"]).toContain("application/json");
    expect(route.request().postDataJSON()).toEqual({ text: "hello AVoiceAway" });
    return json(route, 200, { ...okTurn, transcript: "hello AVoiceAway", reply: "Namaste!" });
  });
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silence }));

  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("voice-error")).toContainText("microphone is blocked");
  await typeIn(page, "hello AVoiceAway");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("reply")).toHaveText("Namaste!");
});

test("voice API rejects bad input before any provider is called", async ({ page, browser }) => {
  await elderPage(page, browser);
  const post = (data: unknown, headers: Record<string, string> = { "idempotency-key": "validation-key-1" }, multipart?: Record<string, string | { name: string; mimeType: string; buffer: Buffer }>) =>
    page.request.post("/api/voice/turn", { headers: { ...origin, ...headers }, ...(multipart ? { multipart } : { data }) });
  const code = async (res: Awaited<ReturnType<typeof post>>) => (await res.json()).error?.code;

  const noKey = await post({ text: "hi" }, {});
  expect([noKey.status(), await code(noKey)]).toEqual([400, "bad_request"]);

  const badKey = await post({ text: "hi" }, { "idempotency-key": "short" });
  expect(badKey.status()).toBe(400);

  const empty = await post({ text: "   " });
  expect(empty.status()).toBe(400);

  const tooLong = await post({ text: "a".repeat(1001) });
  expect(tooLong.status()).toBe(400);

  const notWav = await post(undefined, undefined, { audio: { name: "x.wav", mimeType: "audio/wav", buffer: Buffer.from("this is not a wav file at all, nope nope nope nope nope") } });
  expect([notWav.status(), await code(notWav)]).toEqual([400, "bad_audio"]);

  const tooLongAudio = Buffer.from(encodeWav16kMono(new Float32Array(16_000 * 31), 16_000));
  const long = await post(undefined, undefined, { audio: { name: "x.wav", mimeType: "audio/wav", buffer: tooLongAudio } });
  expect([long.status(), await code(long)]).toEqual([400, "bad_audio"]);

  const missingFile = await post(undefined, undefined, { other: "x" });
  expect([missingFile.status(), await code(missingFile)]).toEqual([400, "bad_audio"]);

  const unknownTurn = await page.request.get("/api/voice/tts?turn=11111111-1111-4111-8111-111111111111");
  expect([unknownTurn.status(), (await unknownTurn.json()).error.code]).toEqual([404, "not_found"]);
  expect((await page.request.get("/api/voice/tts?turn=not-a-uuid")).status()).toBe(404);
});

test("voice API is for elders only and requires a session", async ({ browser, playwright }) => {
  const caregiver = await (await browser.newContext()).newPage();
  await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/demo`, { headers: origin });
  const asCaregiver = await caregiver.request.post("/api/voice/turn", { headers: { ...origin, "idempotency-key": "caregiver-key-1" }, data: { text: "hi" } });
  expect(asCaregiver.status()).toBe(403);
  const anonymous = await playwright.request.newContext({ baseURL: VOICE_UI_BASE_URL });
  expect((await anonymous.post("/api/voice/turn", { headers: { ...origin, "idempotency-key": "anonymous-key-1" }, data: { text: "hi" } })).status()).toBe(401);
  expect((await anonymous.get("/api/voice/tts?turn=11111111-1111-4111-8111-111111111111")).status()).toBe(401);
  expect((await anonymous.post("/api/providers/verify", { headers: origin })).status()).toBe(401);
});

test("a rate-limited request keeps a Call 112 link right in the error message", async ({ page, browser }) => {
  await elderPage(page, browser);
  await page.route("**/api/voice/turn", (route) => json(route, 429, { error: { code: "rate_limited", message: "Too many voice turns right now. If this is an emergency, press the red Call 112 button." } }));
  await typeIn(page, "hello there, how are you");
  await page.getByRole("button", { name: "Send" }).click();
  const error = page.getByTestId("voice-error");
  await expect(error).toContainText("reached its usage limit");
  await expect(error.getByRole("link", { name: /Call 112/ })).toHaveAttribute("href", "tel:112");
});

test("at the usage limit hands-free listening stops, so nothing more is sent to speech-to-text", async ({ page, browser }) => {
  await elderPage(page, browser);
  let sent = 0;
  await page.route("**/api/voice/turn", (route) => (sent++, json(route, 429, { error: { code: "rate_limited", message: "limit" } })));
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("voice-error")).toContainText("usage limit", { timeout: 15_000 });
  await expect(page.getByTestId("talk")).toHaveAttribute("data-session", "off");
  await page.waitForTimeout(6_000); // the looping fake voice would have been sent again by now
  expect(sent).toBe(1);
});

test("silence shows the server's 'did not hear' message without a reply", async ({ page, browser }) => {
  await elderPage(page, browser);
  await page.route("**/api/voice/turn", (route) => json(route, 200, { status: "no_speech", language: "en-IN", message: "I couldn't hear you. Please try again." }));
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("session-note")).toContainText("couldn't hear you", { timeout: 15_000 });
  await expect(page.getByTestId("reply")).toHaveCount(0);
});

test("fixed emergency guidance is labelled as fixed, and ordinary replies are not", async ({ page, browser }) => {
  await elderPage(page, browser);
  let n = 0;
  await page.route("**/api/voice/turn", (route) => json(route, 200, ++n === 1 ? { ...okTurn, reply: "Please press the red Call 112 button now.", guidance: "fixed" } : okTurn));
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silence }));
  await typeIn(page, "I have chest pain");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("fixed-guidance")).toContainText("Fixed safety guidance");
  await typeIn(page, "hello again");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("reply")).toHaveText("మంచిది అమ్మా.");
  await expect(page.getByTestId("fixed-guidance")).toHaveCount(0);
});
