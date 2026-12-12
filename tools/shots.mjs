// Screenshot the preview build. Usage: node tools/shots.mjs [base] [outDir]. Creates a synthetic household via the app's own API.
import { chromium } from "@playwright/test";
const base = process.argv[2] ?? "http://localhost:3500", out = process.argv[3] ?? "shots";
const o = { origin: base, "content-type": "application/json" };
const b = await chromium.launch({ channel: "chrome" });
const mk = async (vp, extra = {}) => b.newContext({ viewport: vp, baseURL: base, ...extra });
const cg = await mk({ width: 1440, height: 900 }), el = await mk({ width: 390, height: 844 }, { deviceScaleFactor: 2, isMobile: true });
const demo = await cg.request.post("/api/demo", { headers: o, data: { kind: "fresh" } });
if (demo.status() !== 201) throw new Error("demo " + demo.status());
const inv = async (role) => (await (await cg.request.post("/api/invites", { headers: o, data: { role } })).json()).code;
const [cc, ec] = [await inv("caregiver"), await inv("elder")];
// first-run elder (language picker) needs a fresh paired device: shot the picker before choosing
const ep = await el.newPage(); 
await el.request.post("/api/pair", { headers: o, data: { code: ec } });
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
await ep.goto("/elder"); await ep.waitForTimeout(1500); await shot(ep, "01-picker-390");
for (const w of [320, 768]) { await ep.setViewportSize({ width: w, height: 800 }); await ep.waitForTimeout(400); await shot(ep, `01-picker-${w}`); }
await ep.setViewportSize({ width: 390, height: 844 });
await ep.getByTestId("pick-en-IN").click(); await ep.waitForTimeout(2500); await shot(ep, "02-after-pick-390");
await ep.screenshot({ path: `${out}/02b-after-pick-full.png`, fullPage: true });
const cp = await cg.newPage(); await cg.request.post("/api/pair", { headers: o, data: { code: cc } });
await cp.goto("/caregiver"); await cp.waitForTimeout(2500); await shot(cp, "03-caregiver-1440");
await cp.screenshot({ path: `${out}/03b-caregiver-full.png`, fullPage: true });
await cp.setViewportSize({ width: 390, height: 844 }); await cp.waitForTimeout(600); await shot(cp, "04-caregiver-390");
await b.close();
