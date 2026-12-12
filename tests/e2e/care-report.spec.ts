import { readFileSync } from "node:fs";
import { expect, test, type Browser } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

// Downloadable care report, in a real browser against the production build: permissions, download, mobile layout, print/PDF,
// a hidden category and household isolation. Care rows are inserted the way the voice path writes them (no AI keys here).
test.setTimeout(120_000);
const sql = postgres(E2E_DATABASE_URL, { max: 2, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.beforeEach(async () => {
  await resetDatabase(sql);
});
test.afterAll(async () => {
  await sql.end();
});

async function household(browser: Browser, marker: string) {
  const caregiverCtx = await browser.newContext();
  expect((await caregiverCtx.request.post(`${BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const [h] = await sql`select id from households order by created_at desc limit 1`;
  const { code } = await (await caregiverCtx.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const elderCtx = await browser.newContext();
  expect((await elderCtx.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);
  const [e] = await sql`select id from users where household_id = ${h.id} and role = 'elder'`;
  const [m] = await sql`select id from medications where household_id = ${h.id} and name like 'Amlodipine%'`;
  const date = (await sql`select (now() at time zone 'Asia/Kolkata')::date::text as d`)[0].d as string;
  await sql.begin(async (tx) => {
    await tx`insert into medication_reports (household_id, elder_id, medication_id, slot, local_date, status, source, reported_at, excerpt) values (${h.id}, ${e.id}, ${m.id}, 'morning', ${date}, 'taken', 'elder_voice', now(), 'x')`;
    await tx`insert into care_events (household_id, type, actor_user_id, payload) values (${h.id}, 'care.medication_reported', ${e.id}, ${tx.json({ medicationId: m.id, slot: "morning", status: "taken" })})`;
    await tx`insert into wellness_events (household_id, elder_id, kind, label, elder_words, local_date) values (${h.id}, ${e.id}, 'mood', ${marker}, 'w', ${date})`;
    await tx`insert into care_events (household_id, type, actor_user_id, payload) values (${h.id}, 'care.wellness_noted', ${e.id}, ${tx.json({ kind: "mood" })})`;
  });
  return { caregiverCtx, elderCtx };
}

test("report: blocked before consent, downloadable after, mobile-safe, printable to PDF, hidden category absent, other household never present", async ({ browser }) => {
  const A = await household(browser, "A-mood-marker-1");
  await household(browser, "B-mood-marker-2");

  // 1. Before the elder agrees, a caregiver gets nothing; with no session at all it is refused too.
  const blocked = await A.caregiverCtx.request.get(`${BASE_URL}/api/care/report`);
  expect(blocked.status()).toBe(403);
  expect(await blocked.text()).not.toContain("A-mood-marker-1");
  expect((await (await browser.newContext()).request.get(`${BASE_URL}/api/care/report`)).status()).toBe(401);

  // 2. After consent, the caregiver downloads it from the dashboard button.
  expect((await A.elderCtx.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: true } })).status()).toBe(200);
  // Records made before the first grant are withheld from family by design (consent windows). This test inserts its rows BEFORE
  // consent, so start the sharing period a day earlier; the rule itself is covered by tests/integration/consent.test.ts.
  await sql`update consents set granted_at = now() - interval '1 day' where kind = 'share_care_records_with_caregivers'`;
  const page = await A.caregiverCtx.newPage();
  await page.goto(`${BASE_URL}/caregiver#meds-heading`);
  const link = page.getByTestId("download-report");
  await expect(link).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(download.suggestedFilename()).toMatch(/^avoiceaway-care-report-\d{4}-\d{2}-\d{2}\.html$/);
  const saved = readFileSync((await download.path())!, "utf8");
  expect(saved).toContain("A-mood-marker-1");
  expect(saved).toContain("said they took it");
  expect(saved).toContain("not verified");
  expect(saved).not.toContain("B-mood-marker-2"); // household isolation

  // 3. Open it at phone width: no sideways scrolling.
  const res = await A.caregiverCtx.request.get(`${BASE_URL}/api/care/report?days=7`);
  expect(res.headers()["cache-control"]).toContain("no-store");
  const view = await A.caregiverCtx.newPage();
  await view.setViewportSize({ width: 360, height: 740 });
  await view.setContent(await res.text());
  expect(await view.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // 4. Print to PDF in the browser.
  const pdf = await view.pdf({ format: "A4", printBackground: true });
  expect(pdf.length).toBeGreaterThan(2000);
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

  // 5. The elder can read their own; a hidden kind of information disappears from the caregiver's copy.
  const own = await A.elderCtx.request.get(`${BASE_URL}/api/care/report`);
  expect(own.status()).toBe(200);
  expect(await own.text()).toContain("A-mood-marker-1");
  expect((await A.elderCtx.request.post(`${BASE_URL}/api/sharing`, { headers: origin, data: { category: "wellness", shared: false } })).status()).toBe(200);
  const hidden = await (await A.caregiverCtx.request.get(`${BASE_URL}/api/care/report`)).text();
  expect(hidden).not.toContain("A-mood-marker-1");
  expect(hidden).toContain("said they took it"); // medicines were still shared

  // 6. Withdrawing consent closes it again.
  expect((await A.elderCtx.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: false } })).status()).toBe(200);
  expect((await A.caregiverCtx.request.get(`${BASE_URL}/api/care/report`)).status()).toBe(403);
});
