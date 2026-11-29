import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";

// "What I remember" in a real phone-sized browser: shown to the elder only, deletable per item and all at once, and
// a caregiver session can neither see nor delete it.
test.setTimeout(120_000);
const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.beforeEach(async () => {
  await sql`truncate households, rate_limits restart identity cascade`;
});
test.afterAll(async () => {
  await sql.end();
});

test("the elder sees and forgets what was remembered; a caregiver cannot", async ({ browser }) => {
  const caregiverCtx = await browser.newContext();
  expect((await caregiverCtx.request.post(`${BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const { code } = await (await caregiverCtx.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const elderCtx = await browser.newContext();
  expect((await elderCtx.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);
  await elderCtx.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true, language: "en-IN" } });

  const [e] = await sql`select id, household_id from users where role = 'elder' limit 1`;
  await sql`insert into elder_memories (household_id, elder_id, kind, label, value) values (${e.household_id}, ${e.id}, 'family', 'daughter', 'Priya'), (${e.household_id}, ${e.id}, 'visit', 'Ravi visit', 'Ravi is coming on Sunday')`;

  const page = await elderCtx.newPage();
  await page.goto(`${BASE_URL}/elder/memory`);
  await expect(page.getByTestId("memory-list").locator("li")).toHaveCount(2);
  await expect(page.getByTestId("memory-panel")).toContainText("Priya");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // A caregiver session cannot delete the elder's memories, and the caregiver dashboard never shows them.
  const [{ id }] = await sql`select id from elder_memories where label = 'daughter'`;
  expect((await caregiverCtx.request.delete(`${BASE_URL}/api/memory`, { headers: origin, data: { id } })).status()).toBe(403);
  const caregiver = await caregiverCtx.newPage();
  await caregiver.goto(`${BASE_URL}/caregiver`);
  await expect(caregiver.locator("body")).not.toContainText("Priya");

  await page.getByTestId("memory-forget").first().click();
  await expect(page.getByTestId("memory-list").locator("li")).toHaveCount(1);
  await page.getByTestId("memory-forget-all").click();
  await expect(page.getByTestId("memory-empty")).toBeVisible();
  expect(await sql`select 1 from elder_memories`).toHaveLength(0);
});
