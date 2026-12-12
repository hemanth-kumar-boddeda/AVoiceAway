// node tools/shots3.mjs <outDir> [base]. Reuses the saved synthetic households (tools/household.mjs create, once). Creates NO households.
// Telephony must be blanked on the server (it is when 3500 is started with the TWILIO_/TELEPHONY_ variables empty); the journey raises one synthetic SOS.
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { open } from "./household.mjs";
const out = process.argv[2] ?? "shots/r5", base = process.argv[3] ?? "http://localhost:3500";
mkdirSync(out, { recursive: true });
const o = { origin: base, "content-type": "application/json" };
const b = await chromium.launch({ channel: "chrome" });
const snap = (p, n, full = false) => p.screenshot({ path: `${out}/${n}.png`, fullPage: full });
const settle = (p, ms = 2200) => p.waitForTimeout(ms);
const issues = [];
const watch = (p, tag) => { p.on("pageerror", (e) => issues.push(`${tag} pageerror: ${e.message}`)); p.on("console", (m) => m.type() === "error" && issues.push(`${tag} console: ${m.text().slice(0, 160)}`)); };
const overflow = async (p, tag) => { if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) issues.push(`${tag}: horizontal overflow`); };

{ // B: first-run picker, four widths
  const { cg, el } = await open(b, "B", base);
  const p = await el.newPage(); watch(p, "picker"); await p.goto("/elder"); await settle(p, 1800);
  for (const [w, h] of [[390, 844], [320, 640], [768, 1024], [1440, 900]]) { await p.setViewportSize({ width: w, height: h }); await settle(p, 500); await snap(p, `01-picker-${w}`); await overflow(p, `picker ${w}`); }
  await cg.close(); await el.close();
}
{ // A: consented household
  const { cg, el } = await open(b, "A", base);
  const p = await el.newPage(), c = await cg.newPage(); watch(p, "elder"); watch(c, "caregiver");
  for (const lang of ["en-IN", "hi-IN", "te-IN"]) {
    const tag = lang.slice(0, 2);
    await el.request.post("/api/elder/setup", { headers: o, data: { language: lang } });
    await p.goto("/elder"); await settle(p); await snap(p, `02-talk-${tag}-390`); await overflow(p, `talk ${tag}`);
    await c.goto("/caregiver"); await settle(c, 3000); await snap(c, `03-caregiver-${tag}-1440`);
    if (lang === "en-IN") {
      for (const [w, h] of [[320, 640], [768, 1024], [1440, 900], [720, 800]]) { await p.setViewportSize({ width: w, height: h }); await settle(p, 600); await snap(p, `02-talk-en-${w}`); await overflow(p, `talk ${w}`); }
      await p.setViewportSize({ width: 390, height: 844 });
      for (const [path, n] of [["/elder/day", "04-myday-390"], ["/elder/sharing", "06-family-390"], ["/elder/more", "07-more-390"]]) { await p.goto(path); await settle(p, 800); await snap(p, n, n !== "07-more-390"); await overflow(p, n); }
      await snap(c, "03-caregiver-en-1440-full", true);
      for (const [w, h] of [[390, 844], [768, 1024], [1024, 768], [720, 800]]) { await c.setViewportSize({ width: w, height: h }); await settle(c, 700); await snap(c, `03-caregiver-en-${w}`, w === 390); await overflow(c, `caregiver ${w}`); }
      await c.setViewportSize({ width: 1440, height: 900 });
    }
  }
  await el.request.post("/api/elder/setup", { headers: o, data: { language: "te-IN" } });
  await p.emulateMedia({ colorScheme: "dark" }); await c.emulateMedia({ colorScheme: "dark" });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto("/elder"); await settle(p); await snap(p, "08-dark-talk-te-390");
  await p.goto("/elder/day"); await settle(p, 800); await snap(p, "08-dark-myday-te-390", true);
  await c.goto("/caregiver"); await settle(c, 3000); await snap(c, "08-dark-caregiver-1440");
  await p.emulateMedia({ colorScheme: "light" }); await c.emulateMedia({ colorScheme: "light" });
  await el.request.post("/api/elder/setup", { headers: o, data: { language: "en-IN" } });

  // Pre-consent view: the elder withdraws, the caregiver view is captured, the elder grants again (all through the app's own endpoints).
  await el.request.post("/api/consents", { headers: o, data: { granted: false } }); await settle(c, 2500);
  await c.goto("/caregiver"); await settle(c, 2500); await snap(c, "09-caregiver-preconsent-1440");
  await c.setViewportSize({ width: 390, height: 844 }); await settle(c, 500); await snap(c, "09-caregiver-preconsent-390", true); await c.setViewportSize({ width: 1440, height: 900 });
  await el.request.post("/api/consents", { headers: o, data: { granted: true } });

  // Journey: elder SOS (in-app only: telephony is blank) -> caregiver sees it -> acknowledges -> elder sees "seen", never "help is coming".
  await p.goto("/elder"); await settle(p, 1200);
  await p.getByTestId("sos").click(); await settle(p, 500); await snap(p, "05-sos-confirm-390");
  await p.getByTestId("sos-yes").click(); await settle(p, 2500); await snap(p, "05-sos-raised-390");
  await c.goto("/caregiver"); await settle(c, 3000); await snap(c, "05-alert-caregiver-1440");
  await c.getByTestId("ack").first().click(); await settle(c, 2500); await snap(c, "05-alert-acked-caregiver-1440");
  await settle(p, 4000); await snap(p, "05-alert-seen-elder-390");
  const status = await p.getByTestId("alert-status").first().innerText().catch(() => "(none)");
  console.log("elder alert line:", status.replace(/\s+/g, " "));
  await cg.close(); await el.close();
}
await b.close();
console.log(issues.length ? "ISSUES:\n" + [...new Set(issues)].join("\n") : "no console errors or overflow");
