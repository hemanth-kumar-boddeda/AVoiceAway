// Live two-browser demonstration against the RUNNING app (real Sarvam speech recognition, real Gemini, real ElevenLabs voice,
// real PostgreSQL). Synthetic data only.
//   node scripts/live-two-sessions.mjs
// Session A (caregiver, a phone-sized browser) stays open on the dashboard. Session B (elder, a second browser) speaks:
// the sentence is made with Sarvam text-to-speech and played into the browser as its fake microphone, so the real
// microphone path (recording, 16 kHz WAV, speech recognition) runs. The caregiver page must update by itself.
// Measures: end of the elder's confirmation to the caregiver seeing it. Keys are read from .env and never printed.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

try { process.loadEnvFile(".env"); } catch { /* keys are checked below */ }
const BASE = process.env.AVOICEAWAY_URL ?? "http://127.0.0.1:3000";
const sarvamKey = process.env.SARVAM_API_KEY?.trim();
if (!sarvamKey) { console.error("SARVAM_API_KEY is needed to make the spoken sentences."); process.exit(1); }
const OUT = "docs/phase-reports/phase-4-screens";
mkdirSync(OUT, { recursive: true });
mkdirSync("voice-audition/live2", { recursive: true });
const origin = { origin: BASE };
const log = [];
const say = (m) => { console.log(m); log.push(m); };

async function speechFile(name, text, lang) {
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "api-subscription-key": sarvamKey, "content-type": "application/json" },
    body: JSON.stringify({ text, language_code: lang, model: "bulbul:v3", speaker: "ritu", speech_sample_rate: 16000, output_audio_codec: "wav" }),
  });
  if (!res.ok) throw new Error(`Sarvam TTS ${res.status}`);
  const b64 = (await res.json()).audios?.[0];
  const path = resolve(`voice-audition/live2/${name}.wav`); // Chrome needs an absolute path for the fake microphone file
  writeFileSync(path, Buffer.from(b64, "base64"));
  return { path, seconds: Math.max(2, Math.ceil((Buffer.from(b64, "base64").length - 44) / 32000)) };
}

const flags = (file) => ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${file}%noloop`, "--autoplay-policy=no-user-gesture-required"];

// ── session A: the caregiver ──────────────────────────────────────────────────────────────────────────────────────
const idle = await speechFile("silence-placeholder", "మంచిది", "te-IN");
const browserA = await chromium.launch({ channel: "msedge", args: flags(idle.path) });
const ctxA = await browserA.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const A = await ctxA.newPage();
let d;
for (;;) {
  d = await ctxA.request.post(`${BASE}/api/demo`, { headers: origin });
  if (d.status() === 201) break;
  if (d.status() !== 429) throw new Error(`demo failed ${d.status()}`);
  const wait = Number(d.headers()["retry-after"] ?? 60) + 2;
  say(`demo rate limit, waiting ${wait}s`);
  await new Promise((r) => setTimeout(r, wait * 1000));
}
await A.goto(`${BASE}/caregiver`);
const invite = await (await ctxA.request.post(`${BASE}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
await A.getByTestId("consent-pending").waitFor();
say("A (caregiver): dashboard open; shows 'waiting for consent' as expected");

// ── session B: the elder, paired once, then reopened for each spoken sentence ─────────────────────────────────────
const pairCtx = await browserA.newContext();
const pairPage = await pairCtx.newPage();
await pairPage.request.post(`${BASE}/api/pair`, { headers: origin, data: { code: invite.code } });
const elderState = await pairCtx.storageState();
await pairCtx.close();

async function elderSpeaks(label, file, seconds) {
  const browserB = await chromium.launch({ channel: "msedge", args: flags(file) });
  const ctxB = await browserB.newContext({ storageState: elderState, permissions: ["microphone"], viewport: { width: 390, height: 844 } });
  const B = await ctxB.newPage();
  B.on("response", async (r) => { if (r.url().endsWith("/api/voice/turn") && r.request().method() === "POST") { const j = await r.json().catch(() => ({})); say(`   [turn ${r.status()}] upload ${(r.request().postDataBuffer()?.length ?? 0)} bytes, heard: ${JSON.stringify(j.transcript ?? j.message ?? j.error?.message)}, language ${j.language}`); } });
  await B.goto(`${BASE}/elder`);
  await B.getByRole("button", { name: "Talk" }).click();
  await B.getByTestId("voice-status").filter({ hasText: "Listening" }).waitFor();
  await B.waitForTimeout((seconds + 1.5) * 1000);
  await B.getByRole("button", { name: "Tap to send" }).click();
  const t0 = Date.now();
  await B.getByTestId("reply").waitFor({ timeout: 60_000 });
  const heard = await B.getByTestId("exchange").innerText();
  const reply = await B.getByTestId("reply").innerText();
  say(`B (elder) ${label}: reply after ${Date.now() - t0} ms: ${reply}`);
  say(`B (elder) ${label}: what speech recognition heard: ${heard.split("\n").slice(1, 2).join(" ")}`);
  await B.waitForTimeout(2500); // let the reply voice start (real ElevenLabs)
  const note = await B.getByTestId("speech-note").innerText().catch(() => "");
  if (note) say(`B (elder) ${label}: speech note: ${note}`);
  await browserB.close();
  return { reply, replyAt: Date.now() - 2500 };
}

// The elder agrees to share, on their own device (real UI).
{
  const browserB = await chromium.launch({ channel: "msedge", args: flags(idle.path) });
  const ctxB = await browserB.newContext({ storageState: elderState, viewport: { width: 390, height: 844 } });
  const B = await ctxB.newPage();
  await B.goto(`${BASE}/elder`);
  const t0 = Date.now();
  await B.getByRole("button", { name: "Yes, share with my family" }).click();
  await A.getByTestId("summary").waitFor({ timeout: 8000 });
  say(`A saw consent open the dashboard ${Date.now() - t0} ms after the elder's tap`);
  await browserB.close();
}
await A.screenshot({ path: `${OUT}/01-empty-after-consent.png`, fullPage: true });

// 1) Report spoken in Telugu through the real microphone path.
const u1 = await speechFile("report-te", "నేను ఈ రోజు ఉదయం BP టాబ్లెట్ వేసుకున్నాను", "te-IN");
await elderSpeaks("report (spoken Telugu)", u1.path, u1.seconds);
await new Promise((r) => setTimeout(r, 3000));
const before = await A.getByTestId("slot-BP tablet-morning").getAttribute("data-state");
say(`A: after the proposal, before any "yes", the BP tablet slot is '${before}' (must still be no_report)`);

// 2) The spoken confirmation.
const u2 = await speechFile("yes-te", "అవును", "te-IN");
const r2 = await elderSpeaks("confirmation (spoken 'avunu')", u2.path, u2.seconds);
await A.getByTestId("slot-BP tablet-morning").and(A.locator('[data-state="reported_taken"]')).waitFor({ timeout: 8000 });
const seenAfter = Date.now() - r2.replyAt;
say(`A: BP tablet shows 'reported taken' ${seenAfter} ms after the elder's confirmation reply (target <= 3000)`);
say(`A: summary: ${(await A.getByTestId("summary").innerText()).replace(/\n/g, " | ")}`);
await A.screenshot({ path: `${OUT}/02-reported-taken.png`, fullPage: true });

// 3) A correction, typed in the elder's box (the same path as speech after recognition).
async function elderTypes(label, text) {
  const browserB = await chromium.launch({ channel: "msedge", args: flags(idle.path) });
  const ctxB = await browserB.newContext({ storageState: elderState, viewport: { width: 390, height: 844 } });
  const B = await ctxB.newPage();
  await B.goto(`${BASE}/elder`);
  await B.getByLabel("Or type a message").fill(text);
  await B.getByRole("button", { name: "Send" }).click();
  await B.getByTestId("reply").waitFor({ timeout: 60_000 });
  const reply = await B.getByTestId("reply").innerText();
  say(`B (elder) ${label}: ${reply}`);
  await browserB.close();
  return Date.now();
}
await elderTypes("correction asks", "Sorry, I did not take the BP tablet today");
await elderTypes("correction confirms", "అవును");
await A.getByTestId("slot-BP tablet-morning").and(A.locator('[data-state="reported_not_taken"]')).waitFor({ timeout: 8000 });
say(`A: correction shows: ${(await A.getByTestId("correction-BP tablet-morning").innerText())}`);

// 4) Wellness note, typed.
await elderTypes("wellness", "I had two idlis for breakfast and my knee hurts a little");
await A.getByTestId("wellness-list").waitFor({ timeout: 8000 });
say(`A: wellness list: ${(await A.getByTestId("wellness-list").innerText()).replace(/\n/g, " | ")}`);
await A.screenshot({ path: `${OUT}/03-correction-and-notes.png`, fullPage: true });

// 5) The elder withdraws consent on their own device.
{
  const browserB = await chromium.launch({ channel: "msedge", args: flags(idle.path) });
  const ctxB = await browserB.newContext({ storageState: elderState, viewport: { width: 390, height: 844 } });
  const B = await ctxB.newPage();
  await B.goto(`${BASE}/elder`);
  const t = Date.now();
  await B.getByRole("button", { name: "Stop sharing with my family" }).click();
  await A.getByTestId("consent-pending").waitFor({ timeout: 8000 });
  say(`A: everything hidden ${Date.now() - t} ms after the elder withdrew consent; wellness list present: ${await A.getByTestId("wellness-list").count()}`);
  await browserB.close();
}
await A.screenshot({ path: `${OUT}/04-after-withdrawal.png`, fullPage: true });
await browserA.close();
writeFileSync("docs/phase-reports/live-two-sessions.log.txt", log.join("\n") + "\n");
say("done");
