// node tools/bite-shots.mjs <outDir> [base] [only]  — synthetic household only (seeded through the app's own API into the isolated DB).
// Fake microphone so "Tap to talk" reaches the listening state without any provider call (placeholder keys on this server).
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { seed } from "./seed.mjs";
const out = process.argv[2] ?? "screens/bite", base = process.argv[3] ?? "http://localhost:3510", only = process.argv[4] ?? "";
mkdirSync(out, { recursive: true });
const o = { origin: base, "content-type": "application/json" };
const b = await chromium.launch({ channel: "msedge", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] });
const issues = [];
const watch = (p, tag) => { p.on("pageerror", (e) => issues.push(`${tag} pageerror: ${e.message}`)); p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && issues.push(`${tag} console: ${m.text().slice(0, 140)}`)); };
const shot = (p, n, full = false) => p.screenshot({ path: `${out}/${n}.png`, fullPage: full });
const wait = (p, ms = 1500) => p.waitForTimeout(ms);
const overflow = async (p, tag) => { if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) issues.push(`${tag}: horizontal overflow`); };
const run = (k) => !only || only.split(",").includes(k);

const { cg, el } = await seed(base, { browser: b, lang: "en-IN", elVp: { width: 390, height: 844 }, cgVp: { width: 1440, height: 900 } });
const p = await el.newPage(), c = await cg.newPage(); watch(p, "elder"); watch(c, "caregiver");
if (run("home")) {
  for (const [w, h] of [[360, 780], [390, 844], [412, 915]]) { await p.setViewportSize({ width: w, height: h }); await p.goto("/elder"); await wait(p); await shot(p, `home-en-${w}`); await overflow(p, `home ${w}`); }
  for (const lang of ["te-IN", "hi-IN"]) { await el.request.post("/api/elder/setup", { headers: o, data: { language: lang } }); await p.setViewportSize({ width: 390, height: 844 }); await p.goto("/elder"); await wait(p); await shot(p, `home-${lang.slice(0, 2)}-390`); }
  await el.request.post("/api/elder/setup", { headers: o, data: { language: "en-IN" } });
}
if (run("sos") || run("screens")) {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto("/elder"); await wait(p, 800);
  await p.getByTestId("sos").click(); await wait(p, 600); await shot(p, "sos-390"); await p.keyboard.press("Escape"); await wait(p, 300);
}
if (run("screens")) {
  for (const [path, n] of [["/elder/day", "care-390"], ["/elder/sharing", "family-390"], ["/elder/more", "more-390"]]) { await p.goto(path); await wait(p, 900); await shot(p, n); await overflow(p, n); }
}
if (run("voice")) {
  await p.setViewportSize({ width: 390, height: 844 }); await p.goto("/elder"); await wait(p, 800);
  await p.getByTestId("talk").click(); await wait(p, 1800); await shot(p, "voice-listening-390");
}
if (run("dash")) {
  for (const [w, h] of [[1440, 900], [1366, 768]]) {
    await c.setViewportSize({ width: w, height: h }); await c.goto("/caregiver"); await wait(c, 2500);
    for (const [hash, n] of [["family-day", "overview"], ["conversations-heading", "conversations"], ["meds-heading", "medication"], ["wellness-heading", "wellbeing"], ["alerts-heading", "alerts"], ["pair-heading", "settings"]]) { await c.evaluate((x) => (location.hash = x), hash); await wait(c, 500); await shot(c, `dash-${n}-${w}`); }
    await overflow(c, `dash ${w}`);
  }
  await c.setViewportSize({ width: 390, height: 844 }); await c.goto("/caregiver#family-day"); await wait(c, 2000); await shot(c, "dash-overview-390", true); await overflow(c, "dash 390");
}
if (run("xp")) {
  // One browser holding BOTH lanes of the seeded synthetic household (the lanes use separate cookies), as the judge showcase does.
  const sc = await cg.storageState(), se = await el.storageState();
  const xc = await b.newContext({ baseURL: base, viewport: { width: 1440, height: 900 }, storageState: { cookies: [...sc.cookies, ...se.cookies], origins: [] } });
  const x = await xc.newPage(); watch(x, "xp");
  for (const [w, h] of [[1440, 900], [1366, 768]]) { await x.setViewportSize({ width: w, height: h }); await x.goto("/experience?clean=1"); await wait(x, 5000); await shot(x, `xp-populated-${w}`); }
  await xc.close();
}
await cg.close(); await el.close(); await b.close();
console.log(issues.length ? "ISSUES:\n" + [...new Set(issues)].join("\n") : "no console errors or overflow");
