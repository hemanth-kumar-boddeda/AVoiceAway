// One identical spoken utterance (a WAV played as the fake microphone) through the REAL browser voice loop of one app instance.
//   node scripts/voice-compare-run.mjs http://localhost:3000 v3
// Real Sarvam STT, Gemini and Sarvam TTS (paid, tiny: one utterance). Saves the reply audio the browser actually received and the
// browser's own timings (end of speech to first audible sound) from localStorage 'avoiceaway.voiceTimings'. Synthetic household.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const [B, label] = process.argv.slice(2);
const OUT = "voice-audition/compare"; mkdirSync(OUT, { recursive: true });
const o = { origin: B };
const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${process.cwd()}/${OUT}/utterance-te.wav`, "--autoplay-policy=no-user-gesture-required"] });
const cg = await browser.newContext(); await cg.request.post(`${B}/api/demo`, { headers: o, data: { kind: "sample" } });
const { code } = await (await cg.request.post(`${B}/api/invites`, { headers: o, data: { role: "elder" } })).json();
const ctx = await browser.newContext({ permissions: ["microphone"] });
await ctx.request.post(`${B}/api/pair`, { headers: o, data: { code } });
await ctx.request.post(`${B}/api/consents`, { headers: o, data: { granted: true } });
await ctx.request.post(`${B}/api/elder/setup`, { headers: o, data: { onboarded: true, language: "te-IN" } });
const page = await ctx.newPage();
let n = 0, ttsMs = null;
page.on("response", async (r) => {
  if (r.url().includes("/api/voice/tts")) { try { const b = await r.body(); writeFileSync(`${OUT}/${label}-reply-${++n}.audio`, b); } catch {} }
});
const req = {}; page.on("request", (r) => { if (r.url().includes("/api/voice/")) req[r.url()] = performance.now(); });
await page.goto(`${B}/elder`, { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Talk|మాట్లాడండి/ }).first().click();
await page.waitForFunction(() => document.querySelector('[data-testid="orb"]')?.getAttribute("data-state") === "speaking", null, { timeout: 40000 }).catch(() => console.log("speaking state not reached"));
await page.waitForTimeout(6000);
const reply = await page.getByTestId("reply").innerText().catch(() => "?");
const timings = await page.evaluate(() => JSON.parse(localStorage.getItem("avoiceaway.voiceTimings") ?? "[]"));
await page.getByRole("button", { name: /Stop|ఆపు|End|ముగించు/ }).first().click().catch(() => {});
console.log(JSON.stringify({ label, reply, timings: timings.filter((t) => t.kind === "turn").slice(0, 2) }, null, 1));
await browser.close();
