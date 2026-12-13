import { chromium } from "@playwright/test";
const b = await chromium.launch({ channel: "chrome" });
const o = { origin: "http://localhost:3500", "content-type": "application/json" };
const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, baseURL: "http://localhost:3500" });
const d = await c.request.post("/api/demo", { headers: o, data: { kind: "fresh" } });
const code = (await (await c.request.post("/api/invites", { headers: o, data: { role: "elder" } })).json()).code;
await c.request.post("/api/pair", { headers: o, data: { code } });
const p = await c.newPage(); await p.goto("/elder"); await p.waitForTimeout(1800);
await p.screenshot({ path: process.argv[2] ?? "shots/pick.png" }); await b.close();
