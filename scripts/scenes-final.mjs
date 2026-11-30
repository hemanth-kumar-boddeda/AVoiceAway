// Captures the 12 illustrated conversation scenes of the REAL elder screen (390x844) and builds a contact sheet from those real
// screenshots. Needs `next start` on SCREENS_BASE (placeholder provider keys, DISPOSABLE e2e database, it truncates it). The
// /api/voice/turn answers are mocked in the browser (each carries the scene the server would decide); no provider is contacted.
// Usage: SCREENS_BASE=http://localhost:3101 node scripts/scenes-final.mjs docs/phase-reports/screens-final/scenes
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import postgres from "postgres";

const BASE = process.env.SCREENS_BASE ?? "http://localhost:3101";
const DB = process.env.E2E_DATABASE_URL ?? "postgres://avoiceaway:avoiceaway_local_dev@localhost:54329/avoiceaway_e2e";
const OUT = process.argv[2] ?? "docs/phase-reports/screens-final/scenes";
mkdirSync(OUT, { recursive: true });
const origin = { origin: BASE };
const SCENES = ["welcome", "name", "age", "world", "medicines", "family", "privacy", "companion", "day", "listening", "help", "connected"];
const sql = postgres(DB, { max: 1, onnotice: () => {} });
await sql`truncate households, rate_limits restart identity cascade`;
await sql.end();

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${path.resolve("tests/fixtures/fake-speech.wav")}`, "--autoplay-policy=no-user-gesture-required"] });
const cg = await browser.newContext();
await cg.request.post(`${BASE}/api/demo`, { headers: origin, data: { kind: "fresh" } });
const { code } = await (await cg.request.post(`${BASE}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
const ctx = await browser.newContext({ viewport: { width: Number(process.env.SCENES_W ?? 390), height: Number(process.env.SCENES_H ?? 844) }, deviceScaleFactor: 2, permissions: ["microphone"] });
await ctx.request.post(`${BASE}/api/pair`, { headers: origin, data: { code } });
await ctx.request.post(`${BASE}/api/consents`, { headers: origin, data: { granted: true } });
await ctx.request.post(`${BASE}/api/elder/setup`, { headers: origin, data: { language: "en-IN" } });
const page = await ctx.newPage();
let n = 0;
await page.route("**/api/voice/turn", (r) => {
  const scene = SCENES[Math.min(n + 1, SCENES.length - 1)];
  n += 1;
  const VIS = { medicines: ["medicine"], family: ["woman", "girl"], privacy: ["privacy"], day: ["calendar"], help: ["phone"], connected: ["heart"], world: ["plant", "music"] };
  return r.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "ok", turnId: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, transcript: "(mock)", reply: "Mocked reply for the scene capture.", language: "en-IN", replyLanguage: "en-IN", scene, visuals: VIS[scene] ?? [], care: { kind: "noted", detail: {} }, control: null, replayed: false, latencyMs: {} }) });
});
await page.route("**/api/voice/tts**", (r) => r.fulfill({ status: 200, contentType: "audio/wav", body: readFileSync("tests/fixtures/fake-speech.wav") }));
await page.goto(`${BASE}/elder`);
await page.waitForTimeout(700);
await page.getByTestId("talk").click();
const files = [];
for (let i = 0; i < SCENES.length; i++) {
  if (i > 0) await page.waitForFunction((s) => document.querySelector('[data-testid="scene-shell"]')?.getAttribute("data-scene") === s, SCENES[i], { timeout: 60000 });
  await page.waitForTimeout(900);
  const f = `${OUT}/${String(i + 1).padStart(2, "0")}-${SCENES[i]}.png`;
  await page.screenshot({ path: f });
  files.push(f);
  console.log("captured", f);
}

// Contact sheet: real screenshots only, laid out 4 x 3.
const sheet = await browser.newContext({ viewport: { width: 1700, height: 1620 } });
const sp = await sheet.newPage();
const figs = files.map((f, i) => `<figure><img src="data:image/png;base64,${readFileSync(f).toString("base64")}"><figcaption>${String(i + 1).padStart(2, "0")} ${SCENES[i]}</figcaption></figure>`).join("");
await sp.setContent(`<body style="margin:0;background:#fbf5ea;font-family:system-ui"><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:24px;padding:28px">${figs}</div><style>figure{margin:0;text-align:center}img{width:100%;border-radius:22px;box-shadow:0 8px 24px rgb(43 16 48/.18)}figcaption{margin-top:6px;font-weight:600;color:#2b1030}</style></body>`);
await sp.waitForTimeout(500);
await sp.screenshot({ path: `${OUT}/contact-sheet.png`, fullPage: true });
await browser.close();
