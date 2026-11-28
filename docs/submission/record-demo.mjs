// Records the app walkthrough for the demo video (screen capture of the REAL running app, not a mock).
// Usage: node docs/submission/record-demo.mjs   (needs the demo server on DEMO_URL, default http://localhost:3300)
// Output: docs/submission/demo-output/*.webm and numbered screenshots. Synthetic household only.
// Honest limits: speech is TYPED into the elder screen (speech-to-text credit is exhausted), replies are text (no voice credit),
// phone alerts are not configured on this server, so alert deliveries show "not sent". Nothing is faked.
import { chromium, devices } from "playwright";
import fs from "node:fs";

const URL_ = process.env.DEMO_URL ?? "http://localhost:3300";
const OUT = new URL("./demo-output/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
fs.mkdirSync(OUT, { recursive: true });
const pause = (p, ms = 1500) => p.waitForTimeout(ms);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
const cg = await browser.newContext({ viewport: { width: 1280, height: 800 }, recordVideo: { dir: OUT, size: { width: 1280, height: 800 } } });
const el = await browser.newContext({ ...devices["Pixel 7"], recordVideo: { dir: OUT, size: { width: 412, height: 915 } }, permissions: ["microphone"] });
const caregiver = await cg.newPage();
const elder = await el.newPage();
let shot = 0;
const snap = async (p, name) => p.screenshot({ path: `${OUT}${String(++shot).padStart(2, "0")}-${name}.png` });

try {
  log("caregiver: start synthetic demo");
  await caregiver.goto(URL_ + "/");
  await pause(caregiver, 2500);
  await snap(caregiver, "home");
  await caregiver.getByRole("button", { name: "Start synthetic demo as caregiver" }).click();
  await caregiver.waitForURL(/caregiver/);
  await pause(caregiver);
  await caregiver.getByRole("button", { name: /Pair Lakshmi/ }).click();
  const code = (await caregiver.getByTestId("invite-code-elder").textContent()).trim();
  await snap(caregiver, "caregiver-before-consent");

  log("elder: pair and consent");
  await elder.goto(URL_ + "/");
  await elder.getByLabel("Pairing code").fill(code);
  await elder.getByRole("button", { name: "Pair this device" }).click();
  await elder.waitForURL(/elder/);
  await pause(elder, 2000);
  await elder.getByRole("button", { name: "Yes, share with my family" }).click();
  await pause(elder, 2000);
  await snap(elder, "elder-home");

  const say = async (text, label) => {
    await elder.locator("#typed-message").fill(text);
    await pause(elder, 800);
    await elder.getByRole("button", { name: /^(Send|పంపండి|भेजें)$/ }).click();
    await elder.getByTestId("reply").waitFor({ timeout: 45000 });
    await elder.getByTestId("reply").scrollIntoViewIfNeeded();
    await pause(elder, 2500);
    await snap(elder, label);
    return (await elder.getByTestId("reply").textContent())?.trim();
  };

  log("elder: two events in one sentence");
  const r1 = await say("Nenu morning BP tablet vesukunna, kaani koncham tired ga undi", "elder-two-events");
  log("reply 1:", r1);
  const r2 = await say("yes", "elder-confirm");
  log("reply 2:", r2);
  await caregiver.reload();
  await pause(caregiver, 3000);
  await snap(caregiver, "caregiver-after-report");

  log("elder: dose question");
  const r3 = await say("Should I take two tablets today?", "elder-dose-declined");
  log("reply 3:", r3);

  log("elder: SOS");
  await elder.getByTestId("sos").click();
  await pause(elder, 1200);
  await snap(elder, "elder-sos-confirm");
  await elder.getByTestId("sos-yes").click();
  await pause(elder, 3000);
  await snap(elder, "elder-sos-sent");
  await caregiver.reload();
  await pause(caregiver, 3500);
  await caregiver.getByTestId("alerts-panel").scrollIntoViewIfNeeded();
  await pause(caregiver, 1500);
  await snap(caregiver, "caregiver-alert");
  log("done");
} catch (e) {
  console.error("FAILED:", String(e).slice(0, 400));
  await snap(caregiver, "failure-caregiver").catch(() => {});
  await snap(elder, "failure-elder").catch(() => {});
  process.exitCode = 1;
} finally {
  await cg.close();
  await el.close();
  await browser.close();
}
