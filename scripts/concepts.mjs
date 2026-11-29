// Renders the two design concepts (docs/design/concept-*.html) at 390px phone and 1280px desktop widths. No app, no providers, no data.
import { mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const OUT = "docs/design/shots";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
const SIZES = [{ n: "390", width: 390, height: 844 }, { n: "desktop", width: 1280, height: 800 }];
for (const [tag, file] of [["a", "concept-a-ivory-hearth"], ["b", "concept-b-night-lantern"]]) {
  for (const screen of ["landing", "elder", "caregiver"]) {
    for (const s of SIZES) {
      const ctx = await browser.newContext({ viewport: { width: s.width, height: s.height }, deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      await page.goto(`${pathToFileURL(resolve(`docs/design/${file}.html`)).href}#${screen}`, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${OUT}/${tag}-${screen}-${s.n}.png`, fullPage: screen !== "elder" });
      if (screen === "landing" && s.n === "390") await page.screenshot({ path: `${OUT}/${tag}-landing-390-first-view.png` });
      await ctx.close();
    }
  }
}
await browser.close();
console.log("done", OUT);
