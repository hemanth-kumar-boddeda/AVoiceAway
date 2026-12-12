import { expect, test, type Page, type Route } from "./fixtures";
import postgres from "postgres";
import { encodeWav16kMono } from "../../src/lib/wav";
import { E2E_DATABASE_URL, VOICE_UI_BASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";
import { FIRST_UTTERANCE_MS } from "./fake-mic";

// Continuous hands-free conversation in the browser, against Chromium's FAKE microphone (a looping recorded-speech fixture) and
// MOCKED /api/voice/* responses. It proves the client loop (listen, detect the end of speech, send, speak, listen again) and that the
// picture follows measured audio. It does not test Sarvam, and it is not a real-microphone test; that is a separate, manual check.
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

async function pairedElder(page: Page, browser: import("@playwright/test").Browser) {
  const caregiver = await (await browser.newContext()).newPage();
  await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/demo`, { headers: origin });
  const { code } = await (await caregiver.request.post(`${VOICE_UI_BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  await page.request.post(`${VOICE_UI_BASE_URL}/api/pair`, { headers: origin, data: { code } });
  await page.request.post(`${VOICE_UI_BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true } });
  await page.goto("/elder");
}

// Representative levels, as raw waveform RMS: the fixture speaks at 0.166, so 0.42 of it is about 0.07, a normal voice near a phone.
// The reply is a tone at 0.12, a normal spoken reply. Nothing is amplified. Chromium's fake device produces no echo (echo is unit tested).
const NORMAL_VOICE = 0.42;
const loudReply = Buffer.from(encodeWav16kMono(Float32Array.from({ length: 16_000 * 20 }, (_, i) => 0.17 * Math.sin(i / 3)), 16_000));
async function micGain(page: Page, value: number) {
  await page.addInitScript((value) => {
    const md = navigator.mediaDevices;
    const original = md.getUserMedia.bind(md);
    md.getUserMedia = async (constraints) => {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      gain.gain.value = value;
      const out = ctx.createMediaStreamDestination();
      ctx.createMediaStreamSource(await original(constraints)).connect(gain).connect(out);
      return out.stream;
    };
  }, value);
}
const timings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("avoiceaway.voiceTimings") ?? "[]") as Record<string, number | string>[]);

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
  // Sample every animation frame inside the page until the orb shows "thinking". Polling over the test connection (the earlier
  // version) took ~0.5 s per sample, so on a loaded machine it could miss the quiet frames entirely and fail at random.
  const { seen, thinking } = await page.evaluate(
    () =>
      new Promise<{ seen: number[]; thinking: boolean }>((resolve) => {
        const seen: number[] = [];
        const t0 = performance.now();
        const tick = () => {
          const bars = document.querySelector('[data-testid="wavebars"]');
          if (bars) seen.push(Math.max(...Array.from(bars.children).map((c) => Number(/scaleY\(([\d.]+)\)/.exec((c as HTMLElement).style.transform)?.[1] ?? 0))));
          if (document.querySelector('[data-testid="orb"]')?.getAttribute("data-state") === "thinking") return resolve({ seen, thinking: true });
          if (performance.now() - t0 > 20_000) return resolve({ seen, thinking: false });
          requestAnimationFrame(tick);
        };
        tick();
      }),
  );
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
  await expect(page.getByTestId("reply")).toContainText("Reply 1", { timeout: FIRST_UTTERANCE_MS });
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
  // The looping fake microphone keeps "speaking" every 7 s, at a random point relative to the reply, and speech over a reply is an
  // interruption: the reply stops and there is nothing left to measure (seen in a full run as zero playback frames). So once the
  // utterance has been sent, the microphone is muted for the rest of this test; the reply then always plays to its end.
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    const original = md.getUserMedia.bind(md);
    md.getUserMedia = async (constraints) => {
      const real = await original(constraints);
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      const out = ctx.createMediaStreamDestination();
      ctx.createMediaStreamSource(real).connect(gain).connect(out);
      (window as unknown as { __muteMic: () => void }).__muteMic = () => gain.gain.setValueAtTime(0, ctx.currentTime);
      return out.stream;
    };
  });
  await pairedElder(page, browser);
  await page.route("**/api/voice/turn", async (route) => {
    await page.evaluate(() => (window as unknown as { __muteMic?: () => void }).__muteMic?.());
    return json(route, turnBody(1));
  });
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: wav }));
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("orb")).toHaveAttribute("data-state", "speaking", { timeout: 30_000 });
  // Every animation frame for 2.5 s, inside the page. Only frames whose bars were drawn from the PLAYBACK analyser count; the bars
  // and their source are written in the same frame. (The earlier version compared the bars with the orb's React-rendered label,
  // which can lag the audio by a render, and it let the fake microphone interrupt the reply.)
  const seen = await page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const out: number[] = [];
        const t0 = performance.now();
        const tick = () => {
          const el = document.querySelector<HTMLElement>('[data-testid="wavebars"]');
          if (el?.dataset.source === "playback") out.push(Math.max(...Array.from(el.children).map((c) => Number(/scaleY\(([\d.]+)\)/.exec((c as HTMLElement).style.transform)?.[1] ?? 0))));
          if (performance.now() - t0 > 2_500) return resolve(out);
          requestAnimationFrame(tick);
        };
        tick();
      }),
  );
  expect(seen.length, "frames drawn from the reply audio").toBeGreaterThan(2);
  return Math.max(...seen);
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

test("a spoken turn records stage timings up to the first audible sound, as numbers only; talking over the reply records the cancel time", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await micGain(page, NORMAL_VOICE);
  await pairedElder(page, browser);
  await page.route("**/api/voice/turn", (route) => json(route, { ...turnBody(1), latencyMs: { stt: 400, llm: 900 } }));
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: loudReply }));
  await page.getByRole("button", { name: "Talk" }).click();
  const rows = () => page.evaluate(() => JSON.parse(localStorage.getItem("avoiceaway.voiceTimings") ?? "[]") as Record<string, number | string>[]);
  await expect.poll(async () => (await rows()).filter((r) => r.kind === "barge").length, { timeout: 60_000 }).toBeGreaterThan(0);
  const all = await rows();
  const turn = all.find((r) => r.kind === "turn" && r.audibleMs !== undefined)!;
  const barge = all.find((r) => r.kind === "barge")!;
  expect(turn).toMatchObject({ fast: 0, endSilenceMs: 1600, bargeHoldMs: 300, sttMs: 400, llmMs: 900 });
  expect(Number(turn.endpointMs)).toBeGreaterThanOrEqual(1500);
  expect(Number(turn.responseMs)).toBeGreaterThanOrEqual(Number(turn.endpointMs));
  expect(Number(turn.audibleMs)).toBeGreaterThanOrEqual(Number(turn.responseMs));
  expect(Number(barge.cancelMs)).toBeGreaterThanOrEqual(250); // the 300 ms hold
  expect(Number(barge.cancelMs)).toBeLessThan(2000);
  for (const row of all) for (const [key, value] of Object.entries(row)) expect(typeof value, key).toBe(key === "kind" ? "string" : "number");
});

test("speaking while the reply is being made drops that reply, and says the next answer was not heard", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await micGain(page, NORMAL_VOICE);
  await pairedElder(page, browser);
  const unheard: (string | undefined)[] = [];
  const spoken: string[] = [];
  await page.route("**/api/voice/turn", async (route) => {
    const n = unheard.push(route.request().headers()["x-reply-unheard"]);
    if (n === 1) await new Promise((r) => setTimeout(r, 9_000)); // the looping voice speaks again before this answers
    await json(route, turnBody(n));
  });
  await page.route("**/api/voice/tts**", (route) => (spoken.push(route.request().url()), route.fulfill({ status: 200, contentType: "audio/wav", body: silence })));
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("reply")).toContainText("Reply 2", { timeout: 60_000 });
  expect(unheard.slice(0, 2)).toEqual([undefined, "1"]);
  expect(spoken.filter((u) => u.includes(turnBody(1).turnId))).toHaveLength(0);
});

// Regression for the v4 live run (2026-12-11): "ఆగండి" over a long reply. The benchmark saw no "pause" event and called the stop
// unverified, but stopPlayback() calls load() after pause(), and load() removes the queued "pause" event (HTML spec). This checks
// the element itself: it stops at once, stays stopped, and the "wait" turn that follows is not spoken (it is stored, not played).
test("talking over a long reply really stops the audio, and a spoken 'wait' after it is not played", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __els: HTMLMediaElement[] };
    w.__els = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) {
      if (!w.__els.includes(this)) w.__els.push(this);
      return play.apply(this, a);
    };
  });
  await micGain(page, NORMAL_VOICE);
  await pairedElder(page, browser);
  let turns = 0;
  await page.route("**/api/voice/turn", (route) => {
    turns += 1;
    return json(route, turns === 1 ? turnBody(1) : { ...turnBody(turns), control: "pause" });
  });
  const spoken: string[] = [];
  await page.route("**/api/voice/tts**", (route) => (spoken.push(route.request().url()), route.fulfill({ status: 200, contentType: "audio/wav", body: loudReply })));
  await page.getByRole("button", { name: "Talk" }).click();
  await expect.poll(async () => (await timings(page)).filter((r) => r.kind === "barge").length, { timeout: 60_000 }).toBeGreaterThan(0);
  const playing = () => page.evaluate(() => (window as unknown as { __els: HTMLMediaElement[] }).__els.filter((a) => !a.paused && !!a.currentSrc && !a.ended).length);
  expect(await playing(), "no reply audio element is still playing right after the interruption").toBe(0);
  await expect.poll(() => turns, { timeout: 30_000 }).toBeGreaterThanOrEqual(2); // the interruption became the "wait" turn
  await page.waitForTimeout(1_500);
  expect(await playing(), "nothing started playing again after the wait turn").toBe(0);
  expect(spoken.filter((u) => !u.includes(turnBody(1).turnId)), "the wait turn asks for no speech").toHaveLength(0);
  await expect(page.getByTestId("orb")).not.toHaveAttribute("data-state", "speaking");
});

test("sound as faint as leaked echo does not interrupt a reply", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await micGain(page, 0.12); // about 0.02: heard by the detector, far below a voice over a reply
  await pairedElder(page, browser);
  await page.route("**/api/voice/turn", (route) => json(route, turnBody(1)));
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: loudReply }));
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("orb")).toHaveAttribute("data-state", "speaking", { timeout: 30_000 });
  await page.waitForTimeout(12_000); // covers at least one more loop of the voice
  await expect(page.getByTestId("orb")).toHaveAttribute("data-state", "speaking");
  expect((await timings(page)).filter((r) => r.kind === "barge")).toHaveLength(0);
});

test("silence gets one spoken prompt, then listening stops without another", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await micGain(page, 0);
  await pairedElder(page, browser);
  let prompts = 0;
  let turns = 0;
  await page.route("**/api/voice/onboarding?quiet=1", (route) => (prompts++, json(route, { active: true, turnId: turnBody(9).turnId, text: "Still there?", language: "en-IN" })));
  await page.route("**/api/voice/turn", (route) => json(route, turnBody(++turns)));
  await page.route("**/api/voice/tts**", (route) => route.fulfill({ status: 200, contentType: "audio/wav", body: silence }));
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("talk")).toHaveAttribute("data-session", "on"); // "off" before the microphone opens means nothing
  await expect(page.getByTestId("talk")).toHaveAttribute("data-session", "off", { timeout: 80_000 });
  expect(prompts).toBe(1);
  expect(turns).toBe(0);
});

test("a slow turn shows one announced status change, and a brief window switch keeps the turn and never speaks while hidden", async ({ page, browser }) => {
  test.setTimeout(60_000);
  // The fake microphone loops speech, which would interrupt (barge in on) a pending reply: it is muted once the turn is on its way.
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    const original = md.getUserMedia.bind(md);
    md.getUserMedia = async (constraints) => {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      (window as unknown as { __gain: GainNode }).__gain = gain;
      const out = ctx.createMediaStreamDestination();
      ctx.createMediaStreamSource(await original(constraints)).connect(gain).connect(out);
      return out.stream;
    };
  });
  await pairedElder(page, browser);
  let turnRequests = 0;
  let ttsWhileHidden = 0;
  let aborted = 0;
  await page.route("**/api/voice/turn", async (route) => {
    turnRequests++;
    await page.evaluate(() => ((window as unknown as { __gain: GainNode }).__gain.gain.value = 0));
    await new Promise((r) => setTimeout(r, 6500)); // slower than the 4 s "still working" status
    return json(route, turnBody(1));
  });
  page.on("requestfailed", (r) => r.url().includes("/api/voice/turn") && aborted++);
  await page.route("**/api/voice/tts**", (route) => {
    void page.evaluate(() => document.visibilityState).then((v) => v === "hidden" && ttsWhileHidden++).catch(() => undefined);
    return route.fulfill({ status: 200, contentType: "audio/wav", body: silence });
  });
  await page.getByRole("button", { name: "Talk" }).click();
  await expect(page.getByTestId("voice-status")).toContainText(/Still working/i, { timeout: 15_000 }); // role=status, so it is announced once
  // Away and back while the reply is still being made.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByTestId("session-note")).toContainText(/microphone is off/i);
  await expect(page.getByTestId("reply")).toContainText("Reply 1", { timeout: 15_000 });
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(turnRequests).toBe(1); // not cancelled, not re-sent
  expect(aborted).toBe(0);
  expect(ttsWhileHidden).toBe(0);
  await expect(page.getByTestId("replay")).toBeVisible(); // resumption is explicit: Play again, or Talk
});
