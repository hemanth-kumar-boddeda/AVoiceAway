import { chromium } from "@playwright/test";
import { seed } from "./seed.mjs";
const base = "http://localhost:3510";
const b = await chromium.launch({ channel: "msedge" });
const { cg, el } = await seed(base, { browser: b, lang: "en-IN", elVp: { width: 390, height: 800 }, cgVp: { width: 1440, height: 900 } });
const p = await el.newPage(); await p.goto("/elder?stage=1"); await p.waitForTimeout(1500);
console.log(JSON.stringify(await p.evaluate(() => ["app-top", "bite-hero", "bite-headline", "bite-art", "talkwrap", "bite-lang"].map((c) => { const e = document.querySelector("." + c); if (!e) return [c, null]; const r = e.getBoundingClientRect(); return [c, Math.round(r.top), Math.round(r.height), getComputedStyle(e).display]; }))));
await p.screenshot({ path: "screens/bite/probe-stage-390x800.png" });
await b.close();
