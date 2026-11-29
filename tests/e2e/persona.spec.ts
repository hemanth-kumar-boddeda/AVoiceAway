import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";

const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.afterAll(async () => {
  await sql.end();
});

test("the elder chooses a man's voice and a family manner, it is remembered after a reload, and a caregiver cannot change it", async ({ browser }) => {
  await sql`truncate households, rate_limits restart identity cascade`;
  const caregiverCtx = await browser.newContext();
  expect((await caregiverCtx.request.post(`${BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const { code } = await (await caregiverCtx.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const elderCtx = await browser.newContext();
  const page = await elderCtx.newPage();
  expect((await page.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);

  await page.goto(`${BASE_URL}/elder/voice`);
  await expect(page.getByTestId("voice-female")).toBeChecked();
  await expect(page.getByTestId("style-friend")).toBeChecked();
  await page.getByTestId("voice-male").click();
  await expect(page.getByTestId("voice-male")).toBeChecked();
  await page.getByTestId("address-amma").click();
  await expect(page.getByTestId("address-amma")).toBeChecked();
  await page.getByTestId("style-family").click();
  await expect(page.getByTestId("style-family")).toBeChecked();

  await page.reload();
  await expect(page.getByTestId("voice-male")).toBeChecked();
  await expect(page.getByTestId("style-family")).toBeChecked();
  const [row] = await sql`select companion_voice as v, companion_style as s, companion_address as a from users where role = 'elder'`;
  expect(row).toEqual({ v: "male", s: "family", a: "amma" });

  // Only the elder's own session may change it; the caregiver gets a refusal and nothing changes.
  const refused = await caregiverCtx.request.post(`${BASE_URL}/api/voice/preferences`, { headers: origin, data: { voice: "female" } });
  expect(refused.status()).toBe(403);
  expect((await sql`select companion_voice as v from users where role = 'elder'`)[0].v).toBe("male");
  // A value outside the allowed choices is refused.
  expect((await page.request.post(`${BASE_URL}/api/voice/preferences`, { headers: origin, data: { voice: "robot" } })).status()).toBe(400);
});
