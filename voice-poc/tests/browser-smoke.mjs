// Real browser, real WebRTC, mock providers. Needs the server running with --mock. Fake microphone: not a real-voice test.
import assert from "node:assert/strict";
import { chromium, devices } from "@playwright/test";

const url = process.env.POC_URL ?? "http://localhost:3230";
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const page = await (await browser.newContext({ ...devices["Pixel 7"], permissions: ["microphone"] })).newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
const events = async () => (await (await fetch(`${url}/api/status`)).json());
const say = (text) => fetch(`${url}/api/mock/say`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
const names = async () => (await events()).events.map((e) => e.event);

await page.goto(url);
await page.getByRole("button", { name: "Talk" }).click();
await page.getByText("Connected. Speak when ready.").waitFor({ timeout: 15000 });
await page.waitForTimeout(1500);
// Loudness of what the browser actually receives from the server.
const heard = () => page.evaluate(async () => {
  const ctx = new AudioContext(), a = ctx.createAnalyser();
  ctx.createMediaStreamSource(document.getElementById("out").srcObject).connect(a);
  await new Promise((r) => setTimeout(r, 250));
  const buf = new Float32Array(a.fftSize); a.getFloatTimeDomainData(buf); await ctx.close();
  return Math.max(...buf.map(Math.abs));
});

assert.equal((await say("ఈ రోజు బాగున్నాను")).status, 200);
await page.waitForTimeout(700);
const during = await heard();
assert.ok(during > 0.05, `reply audio did not reach the browser (peak ${during})`);
await say("హా");
await page.waitForTimeout(200);
assert.ok((await heard()) > 0.05, "acknowledgement cut the reply");
const t = Date.now();
await say("ఆగు");
await page.waitForTimeout(300);
const after = await heard();
assert.ok(after < 0.02, `still audible after stop command (peak ${after})`);
const log = await names();
for (const e of ["first_audio", "suppressed", "interrupt", "paused_by_voice"]) assert.ok(log.includes(e), `missing event ${e}: ${log}`);
await page.screenshot({ path: process.argv[2] ?? "logs/smoke.png", fullPage: true });
await page.getByRole("button", { name: "Stop" }).click();
await page.waitForTimeout(1500);
assert.equal((await events()).active, false, "server session still running after Stop");
// Refresh releases the session, Talk works again, and a second tab takes over without being locked out.
const talk = async (p) => { await p.getByRole("button", { name: "Talk" }).click(); await p.getByText("Connected. Speak when ready.").waitFor({ timeout: 15000 }); };
await talk(page);
await page.reload();
await page.waitForTimeout(1500);
assert.equal((await events()).active, false, "server session still running after refresh");
await talk(page);
const other = await page.context().newPage();
await other.goto(url);
await talk(other);
await page.getByRole("status").getByText("Stopped").waitFor({ timeout: 5000 });
assert.equal((await events()).active, true, "the old tab ended the new session");
await other.close({ runBeforeUnload: true });
await page.waitForTimeout(1500);
assert.equal((await events()).active, false, "server session still running after the tab closed");
assert.deepEqual(errors, []);
// A dropped link, an unreachable server and a provider fault must not read like each other.
const fail = () => page.evaluate(() => { Object.defineProperty(pc, "connectionState", { value: "failed" }); pc.onconnectionstatechange(); });
const shows = (text) => page.getByText(text).waitFor({ timeout: 5000 });
await talk(page);
const id = await page.evaluate(() => session);
await page.route("**/api/status", (r) => r.fulfill({ json: { session: id, events: [{ event: "llm_gave_up", status: 503 }] } }));
await shows("The AI service is busy (not your network)");
await page.unroute("**/api/status");
await fail();
await shows("The audio link dropped after connecting");
await talk(page);
await page.route("**/api/status", (r) => r.abort());
await fail();
await shows("Cannot reach the test server");
await page.unroute("**/api/status");
assert.deepEqual(errors.filter((e) => !e.includes("Failed to load resource")), []);
console.log(JSON.stringify({ ok: true, peakDuring: during.toFixed(2), peakAfterStop: after.toFixed(3), msIncludingWait: Date.now() - t, events: log }));
await browser.close();
