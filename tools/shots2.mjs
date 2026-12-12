// Usage: node tools/shots2.mjs <outDir> [base]. Uses 3 synthetic households per run (demo creation is rate limited to 10/hour).
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { seed } from "./seed.mjs";
const out = process.argv[2] ?? "shots/r5", base = process.argv[3] ?? "http://localhost:3500";
mkdirSync(out, { recursive: true });
const o = { origin: base, "content-type": "application/json" };
const b = await chromium.launch({ channel: "chrome" });
const snap = (p, n, full = false) => p.screenshot({ path: `${out}/${n}.png`, fullPage: full });
const settle = (p, ms = 2200) => p.waitForTimeout(ms);
{ // first run
  const { cg, el } = await seed(base, { browser: b, onboarded: false });
  const p = await el.newPage(); await p.goto("/elder"); await settle(p, 1800);
  for (const [w, h] of [[390, 844], [320, 640], [768, 1024], [1440, 900]]) { await p.setViewportSize({ width: w, height: h }); await settle(p, 500); await snap(p, `01-picker-${w}`); }
  await cg.close(); await el.close();
}
{ // consented household, languages switched through the app's own setup API
  const { cg, el } = await seed(base, { browser: b, lang: "en-IN" });
  const p = await el.newPage(); const c = await cg.newPage();
  for (const lang of ["en-IN", "hi-IN", "te-IN"]) {
    const tag = lang.slice(0, 2);
    await el.request.post("/api/elder/setup", { headers: o, data: { language: lang } });
    await p.goto("/elder"); await settle(p); await snap(p, `02-talk-${tag}-390`);
    await c.goto("/caregiver"); await settle(c, 3000); await snap(c, `03-caregiver-${tag}-1440`);
    if (lang === "en-IN") {
      for (const [w, h] of [[320, 640], [768, 1024], [1440, 900]]) { await p.setViewportSize({ width: w, height: h }); await settle(p, 600); await snap(p, `02-talk-en-${w}`); }
      await p.setViewportSize({ width: 390, height: 844 });
      for (const [path, n] of [["/elder/day", "04-myday-390"], ["/elder/sharing", "06-family-390"], ["/elder/more", "07-more-390"]]) { await p.goto(path); await settle(p, 800); await snap(p, n, n !== "07-more-390"); }
      await snap(c, "03-caregiver-en-1440-full", true);
      for (const [w, h] of [[390, 844], [768, 1024], [1024, 768], [720, 800]]) { await c.setViewportSize({ width: w, height: h }); await settle(c, 700); await snap(c, `03-caregiver-en-${w}`, w === 390); }
      await c.setViewportSize({ width: 1440, height: 900 });
    }
  }
  await el.request.post("/api/elder/setup", { headers: o, data: { language: "te-IN" } });
  await p.emulateMedia({ colorScheme: "dark" }); await c.emulateMedia({ colorScheme: "dark" });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto("/elder"); await settle(p); await snap(p, "08-dark-talk-te-390");
  await c.goto("/caregiver"); await settle(c, 3000); await snap(c, "08-dark-caregiver-1440");
  await cg.close(); await el.close();
}
{ // before consent
  const { cg, el } = await seed(base, { browser: b, consent: false });
  const c = await cg.newPage(); await c.goto("/caregiver"); await settle(c, 3000); await snap(c, "09-caregiver-preconsent-1440");
  await c.setViewportSize({ width: 390, height: 844 }); await settle(c, 600); await snap(c, "09-caregiver-preconsent-390", true);
  await cg.close(); await el.close();
}
await b.close(); console.log("done");
