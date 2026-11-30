// Captures the real app at phone and desktop widths for visual review. Needs `next start` already running against the DISPOSABLE e2e
// database (it truncates it). Usage: SCREENS_BASE=http://localhost:3101 E2E_DATABASE_URL=... node scripts/screens.mjs [outDir]
// Placeholder provider keys are enough: no provider is contacted, the voice UI only needs to render.
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import postgres from "postgres";

const BASE = process.env.SCREENS_BASE ?? "http://localhost:3101";
const DB = process.env.E2E_DATABASE_URL ?? "postgres://avoiceaway:avoiceaway_local_dev@localhost:54329/avoiceaway_e2e";
const OUT = process.argv[2] ?? "docs/phase-reports/screens-review";
mkdirSync(OUT, { recursive: true });
const sql = postgres(DB, { max: 1, onnotice: () => {} });
const origin = { origin: BASE };
const PHONES = [{ name: "360", width: 360, height: 740 }, { name: "390", width: 390, height: 844 }, { name: "430", width: 430, height: 932 }];
const DESKTOP = { name: "desktop", width: 1280, height: 800 };

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
const shot = async (page, name, full = true) => { await page.waitForTimeout(700); await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full }); };

await sql`truncate households, rate_limits restart identity cascade`;
// Judge sandbox: one caregiver session, one elder pairing.
const cg = await browser.newContext();
await cg.request.post(`${BASE}/api/demo`, { headers: origin });
const { code } = await (await cg.request.post(`${BASE}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
const el = await browser.newContext();
await el.request.post(`${BASE}/api/pair`, { headers: origin, data: { code } });
await el.request.post(`${BASE}/api/consents`, { headers: origin, data: { granted: true } });
const cookiesCg = await cg.cookies();
const cookiesEl = await el.cookies();

async function page(cookies, vp, extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, ...extra });
  await ctx.addCookies(cookies);
  return ctx.newPage();
}

for (const vp of [...PHONES, DESKTOP]) {
  const anon = await (await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 })).newPage();
  await anon.goto(BASE);
  await shot(anon, `${vp.name}-01-landing`);
  await anon.close();

  // Elder not yet onboarded: the first run.
  await sql`update users set ui_language = 'en-IN' where role = 'elder'`.catch(() => {});
  const e = await page(cookiesEl, vp);
  await e.goto(`${BASE}/elder`);
  await shot(e, `${vp.name}-02-elder-onboarding-first-view`, false);
  await shot(e, `${vp.name}-03-elder-onboarding-full`);
  await e.close();
}

// Finish onboarding, add a memory, then capture the everyday elder screens (home plus each secondary screen) and the caregiver.
const [elder] = await sql`select id, household_id from users where role = 'elder' limit 1`;
await el.request.post(`${BASE}/api/elder/setup`, { headers: origin, data: { onboarded: true, language: "en-IN" } });
await sql`insert into elder_memories (household_id, elder_id, kind, label, value) values (${elder.household_id}, ${elder.id}, 'family', 'daughter', 'Priya'), (${elder.household_id}, ${elder.id}, 'visit', 'Ravi visit', 'Ravi is coming on Sunday')`;
const SCREENS = [["04-elder-home", "/elder"], ["05-elder-menu", "/elder/more"], ["06-elder-my-day", "/elder/day"], ["07-elder-memory", "/elder/memory"], ["08-elder-voice", "/elder/voice"], ["09-elder-sharing", "/elder/sharing"], ["10-elder-settings", "/elder/settings"]];
for (const vp of [...PHONES, DESKTOP]) {
  for (const [name, path] of SCREENS) {
    if (vp.name === "desktop" && !["04-elder-home", "06-elder-my-day"].includes(name)) continue;
    const e = await page(await el.cookies(), vp, { permissions: ["microphone"] });
    await e.goto(`${BASE}${path}`);
    await shot(e, `${vp.name}-${name}`, false);
    await e.close();
  }
  const c = await page(await cg.cookies(), vp);
  await c.goto(`${BASE}/caregiver`);
  await shot(c, `${vp.name}-20-caregiver-dashboard-first-view`, false);
  await shot(c, `${vp.name}-21-caregiver-dashboard-full`);
  await c.close();
}
// Emergency: the confirmation step, then the alert-sent state (synthetic household: nobody real is contacted).
{
  await el.request.post(`${BASE}/api/elder/setup`, { headers: origin, data: { language: "en-IN" } });
  const e = await page(await el.cookies(), PHONES[1]);
  await e.goto(`${BASE}/elder`);
  await e.getByTestId("sos").click();
  await shot(e, "390-30-elder-emergency-confirm", false);
  await e.getByTestId("sos-yes").click();
  await e.getByTestId("alert-status").waitFor();
  await shot(e, "390-31-elder-emergency-alert-sent", false);
  const c = await page(await cg.cookies(), PHONES[1]);
  await c.goto(`${BASE}/caregiver`);
  await shot(c, "390-32-caregiver-sees-alert", false);
  await e.close();
  await c.close();
}
// Hindi and Telugu elder at 390.
for (const [lang, tag] of [["hi-IN", "hindi"], ["te-IN", "telugu"]]) {
  await el.request.post(`${BASE}/api/elder/setup`, { headers: origin, data: { language: lang } });
  const e = await page(await el.cookies(), PHONES[1]);
  await e.goto(`${BASE}/elder`);
  await shot(e, `390-40-elder-${tag}-home`, false);
  await e.close();
}
await browser.close();
await sql.end();
console.log("done", OUT);
