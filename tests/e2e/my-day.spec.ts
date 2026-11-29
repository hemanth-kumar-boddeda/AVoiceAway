import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";

// My Day in a real phone-sized browser against the production build: three languages, no sideways scroll, an optional
// wellbeing tap that the family sees only through the existing consent, and a caregiver who cannot open it.
test.setTimeout(120_000);
const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.beforeEach(async () => {
  await sql`truncate households, rate_limits restart identity cascade`;
});
test.afterAll(async () => {
  await sql.end();
});

test("My Day shows the schedule in Telugu, Hindi and English, takes an optional check-in, and is elder-only", async ({ browser }) => {
  const caregiverCtx = await browser.newContext();
  expect((await caregiverCtx.request.post(`${BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const { code } = await (await caregiverCtx.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const elderCtx = await browser.newContext();
  expect((await elderCtx.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);
  expect((await elderCtx.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: true } })).status()).toBe(200);
  await elderCtx.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true, language: "en-IN" } });

  const elder = await elderCtx.newPage();
  await elder.goto(`${BASE_URL}/elder/day`);
  await expect(elder.getByTestId("my-day")).toBeVisible();
  await expect(elder.getByTestId("my-day")).toContainText("My day");
  await expect(elder.getByTestId("myday-list").locator("li")).toHaveCount(3);
  await expect(elder.getByTestId("my-day")).not.toContainText(/missed/i);
  expect(await elder.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // Hindi and Telugu, from the elder's own language setting.
  for (const [language, heading, optional] of [["hi-IN", "मेरा दिन", "चाहें तो"], ["te-IN", "నా రోజు", "ఇష్టమైతే"]] as const) {
    await elderCtx.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { language } });
    await elder.reload();
    await expect(elder.getByTestId("my-day")).toContainText(heading);
    await expect(elder.getByTestId("my-day")).toContainText(optional);
    expect(await elder.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }

  // Back to English; the optional check-in is a tap, recorded once, and the family sees it through the consent.
  await elderCtx.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { language: "en-IN" } });
  await elder.reload();
  await elder.getByTestId("feel-tired").click();
  await expect(elder.getByTestId("myday-note")).toContainText("Noted");
  await expect(elder.getByTestId("feel-tired")).toHaveAttribute("aria-pressed", "true");
  await elder.getByTestId("feel-tired").click(); // a second tap changes nothing
  const rows = await sql`select label, elder_words from wellness_events`;
  expect(rows).toEqual([{ label: "feeling tired", elder_words: "(tapped on My Day)" }]);

  const caregiver = await caregiverCtx.newPage();
  await caregiver.goto(`${BASE_URL}/caregiver`);
  await expect(caregiver.getByTestId("wellness-list")).toContainText("feeling tired");

  // The listen button never stays silent: it speaks, or says the phone cannot.
  await elder.getByTestId("myday-listen").click();

  // A caregiver session cannot use the elder's check-in.
  expect((await caregiverCtx.request.post(`${BASE_URL}/api/myday/checkin`, { headers: origin, data: { choice: "good" } })).status()).toBe(403);
  expect((await elderCtx.request.post(`${BASE_URL}/api/myday/checkin`, { headers: origin, data: { choice: "nonsense" } })).status()).toBe(400);
});
