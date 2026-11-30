// Real-app screenshots of the three-panel /experience page at 1366x768 and 1920x1080: empty/private, after consent, a medicine draft
// and its caregiver verification, an alert and its acknowledgement, plus the sample household (daily care). Backend state changes go
// through the REAL API routes; the only direct writes are one medicine draft (what a spoken medicine would create) and its event,
// because a spoken turn needs a live provider. Needs `next start` on SCREENS_BASE with placeholder keys and the DISPOSABLE e2e database.
// Usage: SCREENS_BASE=http://localhost:3101 node scripts/flows-final.mjs docs/phase-reports/screens-final/flows
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import postgres from "postgres";

const BASE = process.env.SCREENS_BASE ?? "http://localhost:3101";
const DB = process.env.E2E_DATABASE_URL ?? "postgres://avoiceaway:avoiceaway_local_dev@localhost:54329/avoiceaway_e2e";
const OUT = process.argv[2] ?? "docs/phase-reports/screens-final/flows";
mkdirSync(OUT, { recursive: true });
const sql = postgres(DB, { max: 1, onnotice: () => {} });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
const ELDER = { origin: BASE, referer: `${BASE}/elder` };
const FAMILY = { origin: BASE, referer: `${BASE}/caregiver` };
const out = [];

for (const vp of [{ n: "1920x1080", width: 1920, height: 1080 }, { n: "1366x768", width: 1366, height: 768 }]) {
  await sql`truncate households, rate_limits restart identity cascade`;
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, permissions: ["microphone"] });
  const page = await ctx.newPage();
  const shot = async (name) => { await page.waitForTimeout(1800); await page.screenshot({ path: `${OUT}/${vp.n}-${name}.png` }); };
  await page.goto(`${BASE}/experience`);
  await page.getByTestId("xp-start").click();
  await page.waitForSelector('[data-testid="frame-elder"]');
  await shot("01-private-before-consent");
  const overflow = await page.evaluate(() => ({ h: document.documentElement.scrollHeight - window.innerHeight, w: document.documentElement.scrollWidth - window.innerWidth }));
  out.push(`${vp.n}: page overflow vertical=${overflow.h}px horizontal=${overflow.w}px`);

  const api = ctx.request;
  await api.post(`${BASE}/api/elder/setup`, { headers: ELDER, data: { language: "en-IN" } });
  const [elder] = await sql`select id, household_id from users where role = 'elder' order by created_at desc limit 1`;
  await sql`insert into medication_drafts (household_id, elder_id, heard_name, heard_slots) values (${elder.household_id}, ${elder.id}, 'Telma', ${["morning"]})`;
  await sql`insert into care_events (household_id, type, payload) values (${elder.household_id}, 'medication.draft_created', '{}')`;
  const consent = await api.post(`${BASE}/api/consents`, { headers: ELDER, data: { granted: true } });
  out.push(`${vp.n}: consent ${consent.status()}`);
  await page.reload();
  await shot("02-after-consent-medicine-draft");

  const [draft] = await sql`select id from medication_drafts where elder_id = ${elder.id} limit 1`;
  const confirm = await api.post(`${BASE}/api/care/drafts/${draft.id}`, { headers: FAMILY, data: { action: "confirm", name: "Telma", doseText: "40 mg (synthetic)", slots: ["morning"], checkedAgainstPrescription: true } });
  out.push(`${vp.n}: caregiver verification ${confirm.status()}`);
  await page.reload();
  await shot("03-medicine-verified");

  const alert = await api.post(`${BASE}/api/alerts`, { headers: ELDER, data: {} });
  out.push(`${vp.n}: alert raised ${alert.status()}`);
  await page.reload();
  await shot("04-alert-requested");
  const [row] = await sql`select id from alerts order by created_at desc limit 1`;
  const ack = await api.post(`${BASE}/api/alerts/${row.id}/ack`, { headers: FAMILY, data: {} });
  out.push(`${vp.n}: acknowledged ${ack.status()}`);
  await page.reload();
  await shot("05-alert-acknowledged");
  await ctx.close();
}

// Daily care: the labelled sample household's caregiver dashboard (populated, synthetic).
const sctx = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2 });
await sctx.request.post(`${BASE}/api/demo`, { headers: { origin: BASE }, data: { kind: "sample" } });
const sp = await sctx.newPage();
await sp.goto(`${BASE}/caregiver`);
await sp.waitForTimeout(1500);
await sp.screenshot({ path: `${OUT}/sample-daily-care-caregiver.png`, fullPage: true });
await browser.close();
await sql.end();
console.log(out.join("\n"));
