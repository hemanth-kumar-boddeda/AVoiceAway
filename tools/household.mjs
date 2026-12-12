// Creates the reusable synthetic households ONCE (2 demo creations) and saves their sessions, so screenshot and regression runs never
// consume the creation quota again. A = consented, onboarded, with records. B = fresh (first-run language picker).
// node tools/household.mjs create [base]   (refuses if files exist)   |   import { open } from "./household.mjs"
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync } from "node:fs";
import { seed } from "./seed.mjs";
const dir = new URL("./.household/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
export const files = (n) => ({ cg: `${dir}${n}-cg.json`, el: `${dir}${n}-el.json` });
/** Contexts for a saved household. Demo households expire after 24 h; then run `create` again. */
export async function open(browser, name, base, { cgVp = { width: 1440, height: 900 }, elVp = { width: 390, height: 844 }, scheme = "light" } = {}) {
  const f = files(name);
  return {
    cg: await browser.newContext({ storageState: f.cg, baseURL: base, viewport: cgVp, colorScheme: scheme }),
    el: await browser.newContext({ storageState: f.el, baseURL: base, viewport: elVp, deviceScaleFactor: 2, isMobile: true, colorScheme: scheme }),
  };
}
if (process.argv[2] === "create") {
  const base = process.argv[3] ?? "http://localhost:3500";
  mkdirSync(dir, { recursive: true });
  if (existsSync(files("A").cg)) throw new Error("household files exist; delete tools/.household to recreate");
  const b = await chromium.launch({ channel: "chrome" });
  for (const [n, opts] of [["A", { onboarded: true }], ["B", { onboarded: false }]]) { const r = await seed(base, { browser: b, save: `${dir}${n}`, ...opts }); await r.cg.close(); await r.el.close(); }
  await b.close(); console.log("saved A and B in tools/.household");
}
