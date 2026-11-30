// SCREENSHOT FIXTURE ONLY. Inserts synthetic rows into the disposable avoiceaway_e2e database (mock server on :3101, placeholder provider keys)
// so the three-panel layout can be photographed in its filled states. It is not a recording of real voice and is labelled as such in the docs.
import postgres from "postgres";
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const DB = process.env.E2E_DATABASE_URL ?? "postgres://avoiceaway:avoiceaway_local_dev@localhost:54329/avoiceaway_e2e";
const url = DB;
if (!url.endsWith("avoiceaway_e2e")) throw new Error("refusing: not the e2e database");
const sql = postgres(url);
const OUT = "docs/phase-reports/screens-final/xp";
mkdirSync(OUT, { recursive: true });
const ev = (h, type, payload) => sql`insert into care_events (household_id, type, payload) values (${h}, ${type}, ${sql.json(payload)})`;
const b = await chromium.launch({ channel: "msedge" });
for (const [w, h] of [[1366, 768], [1920, 1080]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  const p = await ctx.newPage();
  await p.goto("http://localhost:3101/experience");
  await p.getByTestId("xp-start").click();
  await p.waitForTimeout(2500);
  const [el] = await sql`select u.id, u.household_id from users u where u.role='elder' order by u.created_at desc limit 1`;
  const H = el.household_id;
  await p.screenshot({ path: `${OUT}/${w}x${h}-0-empty.png` });
  await sql`update users set preferred_name='Rajinikanth', age_years=72, preferred_language='te-IN', voice_onboarding=${sql.json({ step: "name" })} where id=${el.id}`;
  await ev(H, "voice.turn", { language: "te-IN", step: "language", next: "name", what: "onboarding" });
  await ev(H, "voice.turn", { language: "te-IN", step: "name_confirm", next: "age", what: "onboarding" });
  await p.waitForTimeout(3500);
  await p.screenshot({ path: `${OUT}/${w}x${h}-1-name-age.png` });
  await sql`insert into medication_drafts (household_id, elder_id, heard_name, heard_slots) values (${H}, ${el.id}, 'Telmisartan', ${["morning"]})`;
  await ev(H, "medication.draft_created", {});
  await sql`insert into consents (household_id, elder_id, kind, text_version) values (${H}, ${el.id}, 'share_care_records_with_caregivers', '2026-11-29.v2')`;
  await ev(H, "consent.granted", {});
  await p.waitForTimeout(7000);
  await p.screenshot({ path: `${OUT}/${w}x${h}-2-draft-consent.png` });
  const f = await ctx.newPage(); await f.setViewportSize({ width: 390, height: 1100 }); await f.goto("http://localhost:3101/caregiver"); await f.waitForTimeout(1500); await f.screenshot({ path: `${OUT}/${w}-family-full.png`, fullPage: true });
  await ctx.close();
}
await b.close();
await sql.end();
