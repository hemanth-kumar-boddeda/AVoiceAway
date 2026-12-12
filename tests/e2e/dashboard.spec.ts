import { expect, test, type Page } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

// Two real browser sessions against the production build: an elder device and a caregiver device.
// The elder's own actions (consent, sharing choices) go through the real elder UI. Care records that the voice path would
// write (the e2e server has no AI keys, so it cannot run a conversation) are inserted into PostgreSQL exactly as the voice
// path writes them: a row plus a care-feed event in the same transaction. The caregiver page must pick them up by itself.
// The voice-to-database path itself is covered by the integration tests and by scripts/live-two-sessions.mjs (real providers).
test.describe.configure({ mode: "serial" });
test.setTimeout(120_000); // includes waiting out a simulated outage until the page calls itself stale

const sql = postgres(E2E_DATABASE_URL, { max: 2, onnotice: () => {} });
const origin = { origin: BASE_URL };
const SYNC_BUDGET_MS = 3500; // target is 3 s: one 2 s poll plus a fetch; the extra half second is slack for a loaded machine

test.beforeAll(async () => {
  await resetDatabase(sql);
});
test.afterAll(async () => {
  await sql.end();
});

async function ids() {
  const [h] = await sql`select id from households order by created_at desc limit 1`;
  const [elder] = await sql`select id from users where household_id = ${h.id} and role = 'elder'`;
  const [med] = await sql`select id from medications where household_id = ${h.id} and name like 'Amlodipine%'`;
  return { household: h.id as string, elder: elder.id as string, med: med.id as string };
}
const today = async () => (await sql`select (now() at time zone 'Asia/Kolkata')::date::text as d`)[0].d as string;

async function insertReport(status: "taken" | "not_taken", supersede = false) {
  const { household, elder, med } = await ids();
  const date = await today();
  await sql.begin(async (tx) => {
    const newId = crypto.randomUUID();
    if (supersede) await tx`update medication_reports set superseded_by = ${newId} where elder_id = ${elder} and medication_id = ${med} and local_date = ${date} and slot = 'morning' and superseded_by is null`;
    await tx`insert into medication_reports (id, household_id, elder_id, medication_id, slot, local_date, status, source, reported_at) values (${newId}, ${household}, ${elder}, ${med}, 'morning', ${date}, ${status}, 'elder_voice', now())`;
    await tx`insert into care_events (household_id, type, actor_user_id, payload) values (${household}, ${supersede ? "care.medication_changed" : "care.medication_reported"}, ${elder}, ${tx.json({ medicationId: med, slot: "morning", status })})`;
  });
}
async function insertWellness(kind: string, label: string) {
  const { household, elder } = await ids();
  const date = await today();
  await sql.begin(async (tx) => {
    await tx`insert into wellness_events (household_id, elder_id, kind, label, elder_words, local_date) values (${household}, ${elder}, ${kind}, ${label}, 'private words that must never reach the dashboard', ${date})`;
    await tx`insert into care_events (household_id, type, actor_user_id, payload) values (${household}, 'care.wellness_noted', ${elder}, ${tx.json({ kind })})`;
  });
}
async function within(page: Page, check: () => Promise<void>, label: string) {
  const t0 = Date.now();
  await check();
  const ms = Date.now() - t0;
  console.log(`sync: ${label} appeared after ${ms} ms`);
  expect(ms, `${label} took ${ms} ms`).toBeLessThan(SYNC_BUDGET_MS);
}

test("elder and caregiver sessions: consent, live updates, corrections, sharing choices, outage, withdrawal", async ({ browser }) => {
  const caregiverCtx = await browser.newContext();
  const caregiver = await caregiverCtx.newPage();
  await caregiver.goto("/");
  await caregiver.getByTestId("demo-sample").click();
  await expect(caregiver).toHaveURL(/\/caregiver$/);
  await caregiver.evaluate(() => (location.hash = "pair-heading")); // the Devices view
  await caregiver.getByRole("button", { name: /Pair Lakshmi/ }).click();
  const code = (await caregiver.getByTestId("invite-code-elder").textContent())!.trim();
  await caregiver.evaluate(() => (location.hash = "family-day")); // back to Today

  const elder = await (await browser.newContext()).newPage();
  await elder.goto("/pair");
  await elder.getByLabel("Pairing code").fill(code);
  await elder.getByRole("button", { name: "Pair this device" }).click();
  await expect(elder).toHaveURL(/\/elder$/);

  // Before the elder agrees: the caregiver sees a waiting message, the connection is live, and no data is available.
  await expect(caregiver.getByTestId("consent-pending")).toBeVisible();
  await expect(caregiver.getByTestId("sync-status")).toContainText("Live");
  await expect(caregiver.getByTestId("medication-list")).toHaveCount(0);

  // The elder consents on their own device; the caregiver's page opens up by itself.
  await elder.goto("/elder/sharing");
  await elder.getByRole("button", { name: "Yes, share with my family" }).click();
  await within(caregiver, () => expect(caregiver.getByTestId("summary")).toContainText("Nothing has been reported today."), "consent");
  await expect(caregiver.getByTestId("slot-BP tablet-morning")).toHaveAttribute("data-state", "no_report");
  await expect(caregiver.getByTestId("slot-BP tablet-morning")).toContainText("This does not mean it was missed");
  await expect(caregiver.getByTestId("last-updated")).toContainText(/just now|seconds ago/);

  // A confirmed medicine report appears on its own, as REPORTED, with its time.
  await insertReport("taken");
  await within(caregiver, () => expect(caregiver.getByTestId("slot-BP tablet-morning")).toHaveAttribute("data-state", "reported_taken"), "medicine report");
  await expect(caregiver.getByTestId("slot-BP tablet-morning")).toContainText(/Reported taken at \d{1,2}:\d{2} (am|pm)/);
  await expect(caregiver.getByTestId("slot-BP tablet-morning")).toContainText("Not checked");
  await expect(caregiver.getByTestId("summary")).toContainText("said they took it in the morning");
  await expect(caregiver.getByTestId("new-updates")).toContainText("1 new update");

  // A correction shows the new state and keeps the history visible.
  await insertReport("not_taken", true);
  await within(caregiver, () => expect(caregiver.getByTestId("slot-BP tablet-morning")).toHaveAttribute("data-state", "reported_not_taken"), "correction");
  await expect(caregiver.getByTestId("correction-BP tablet-morning")).toContainText("Corrected: taken at");
  await expect(caregiver.getByTestId("summary")).toContainText("was corrected");

  // Wellness notes appear as short labels only.
  await insertWellness("symptom", "headache");
  await within(caregiver, () => expect(caregiver.getByTestId("wellness-list")).toContainText("headache"), "wellness note");
  await expect(caregiver.locator("body")).not.toContainText("private words that must never reach the dashboard");
  await caregiver.getByRole("button", { name: "Mark as seen" }).click();
  await expect(caregiver.getByTestId("new-updates")).toHaveCount(0, { timeout: SYNC_BUDGET_MS });

  // The elder hides wellness notes: the caregiver is told it is not shared (not that it is empty), and it comes back when shared again.
  await elder.getByTestId("share-wellness").click();
  await expect(elder.getByTestId("share-wellness")).not.toBeChecked();
  await within(caregiver, () => expect(caregiver.getByTestId("wellness-hidden")).toBeVisible(), "hiding wellness notes");
  await expect(caregiver.getByTestId("wellness-list")).toHaveCount(0);
  await caregiver.evaluate(() => (location.hash = "meds-heading")); // medicines have their own view
  await expect(caregiver.getByTestId("slot-BP tablet-morning")).toBeVisible(); // medicines are still shared
  await caregiver.evaluate(() => (location.hash = "family-day"));
  await elder.getByTestId("share-wellness").click();
  await expect(elder.getByTestId("share-wellness")).toBeChecked();
  await within(caregiver, () => expect(caregiver.getByTestId("wellness-list")).toContainText("headache"), "sharing wellness notes again");

  // A lost connection is shown honestly: first "reconnecting", then "not up to date", and it recovers by itself.
  await caregiverCtx.setOffline(true);
  await expect(caregiver.getByTestId("sync-status")).toContainText("Reconnecting", { timeout: 5000 });
  await expect(caregiver.getByTestId("sync-status")).toContainText("Not up to date", { timeout: 25_000 });
  await expect(caregiver.getByTestId("stale-warning")).toContainText("may be out of date");
  await insertWellness("meal", "two idlis"); // happens while the caregiver is offline
  await caregiverCtx.setOffline(false);
  await within(caregiver, () => expect(caregiver.getByTestId("wellness-list")).toContainText("two idlis"), "recovery after the outage");
  await expect(caregiver.getByTestId("sync-status")).toContainText("Live");
  await expect(caregiver.getByTestId("stale-warning")).toHaveCount(0);

  // The elder withdraws consent: everything disappears from the caregiver's screen at once.
  await elder.goto("/elder/sharing");
  await elder.getByRole("button", { name: "Stop sharing with my family" }).click();
  await within(caregiver, () => expect(caregiver.getByTestId("consent-pending")).toBeVisible(), "consent withdrawal");
  await expect(caregiver.getByTestId("medication-list")).toHaveCount(0);
  await expect(caregiver.getByTestId("wellness-list")).toHaveCount(0);
  await expect(caregiver.locator("body")).not.toContainText("headache");
  const blocked = await caregiver.request.get("/api/care/dashboard");
  expect(blocked.status()).toBe(403);

  // Sharing again restores it, with the earlier history, and a small caregiver can still choose another day.
  await elder.goto("/elder/sharing");
  await elder.getByRole("button", { name: "Yes, share with my family" }).click();
  await expect(caregiver.getByTestId("slot-BP tablet-morning")).toHaveAttribute("data-state", "reported_not_taken", { timeout: SYNC_BUDGET_MS });
  await caregiver.getByRole("button", { name: "Yesterday" }).click();
  await expect(caregiver.getByTestId("summary")).toContainText("Nothing has been reported yesterday.");
});

test("access control: strangers, elders and caregivers each get only their own endpoints", async ({ browser, playwright }) => {
  const anon = await playwright.request.newContext({ baseURL: BASE_URL });
  for (const path of ["/api/care/dashboard", "/api/care/version"]) expect((await anon.get(path)).status()).toBe(401);
  expect((await anon.post("/api/care/seen", { headers: origin })).status()).toBe(401);
  expect((await anon.post("/api/sharing", { headers: origin, data: { category: "wellness", shared: false } })).status()).toBe(401);

  const caregiver = await (await browser.newContext()).newPage();
  await caregiver.request.post(`${BASE_URL}/api/demo`, { headers: origin });
  const { code } = await (await caregiver.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  // A caregiver cannot change what the elder shares.
  expect((await caregiver.request.post(`${BASE_URL}/api/sharing`, { headers: origin, data: { category: "wellness", shared: false } })).status()).toBe(403);

  const elder = await (await browser.newContext()).newPage();
  await elder.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } });
  // An elder cannot read the caregiver dashboard or mark things seen.
  expect((await elder.request.get(`${BASE_URL}/api/care/dashboard`)).status()).toBe(403);
  expect((await elder.request.post(`${BASE_URL}/api/care/seen`, { headers: origin })).status()).toBe(403);
  // A bad category is refused, not guessed.
  expect((await elder.request.post(`${BASE_URL}/api/sharing`, { headers: origin, data: { category: "everything", shared: false } })).status()).toBe(400);
  // A cross-site request is refused.
  expect((await elder.request.post(`${BASE_URL}/api/sharing`, { headers: { origin: "https://evil.example" }, data: { category: "wellness", shared: false } })).status()).toBe(403);
});
