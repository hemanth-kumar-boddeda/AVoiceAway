import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const BASE = "http://localhost:3101"; mkdirSync("docs/phase-reports/screens-v2/xp", { recursive: true });
const b = await chromium.launch({ channel: "msedge", args: ["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"] });
for (const [w,h] of [[1366,768],[1920,1080]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, permissions: ["microphone"] });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/experience`); await p.getByTestId("xp-start").click(); await p.waitForTimeout(6000);
  const m = await p.evaluate(() => ({ sh: document.documentElement.scrollHeight, ih: innerHeight, sw: document.documentElement.scrollWidth, iw: innerWidth }));
  console.log(w, h, JSON.stringify(m));
  await p.screenshot({ path: `docs/phase-reports/screens-v2/xp/${w}x${h}.png` });
  await ctx.close();
}
await b.close();
