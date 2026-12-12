import { expect, test } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL, VOICE_UI_BASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.afterAll(async () => {
  await sql.end();
});

async function pairHousehold(browser: import("@playwright/test").Browser) {
  await resetDatabase(sql);
  const caregiverCtx = await browser.newContext();
  expect((await caregiverCtx.request.post(`${BASE_URL}/api/demo`, { headers: origin })).status()).toBe(201);
  const { code } = await (await caregiverCtx.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const elderCtx = await browser.newContext();
  expect((await elderCtx.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } })).status()).toBe(200);
  expect((await elderCtx.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: true } })).status()).toBe(200);
  // A first-run elder now sees the language picker; these tests are about alerts, so the language is chosen and setup finished.
  expect((await elderCtx.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { language: "en-IN", onboarded: true } })).status()).toBe(200);
  return { caregiverCtx, elderCtx };
}

test("the scheduler endpoint is closed without the secret, and phone endpoints refuse unsigned requests", async ({ request }) => {
  expect((await request.post(`${BASE_URL}/api/internal/tick`)).status()).toBe(401);
  expect((await request.post(`${BASE_URL}/api/internal/tick`, { headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  const ok = await request.post(`${BASE_URL}/api/internal/tick`, { headers: { authorization: "Bearer e2e-cron-secret" } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ prompts: expect.any(Object), sent: expect.any(Object) });
  // Telephony is not configured here: receipts and keypresses are refused, not trusted.
  for (const path of ["status", "gather"]) expect((await request.post(`${BASE_URL}/api/telephony/${path}?n=11111111-1111-4111-8111-111111111111`, { form: { CallStatus: "completed" } })).status()).toBe(503);
});

test("the SOS button raises an alert; the caregiver sees its true state, acknowledges it, and the elder sees it was seen, not that help is coming", async ({ browser }) => {
  const { caregiverCtx, elderCtx } = await pairHousehold(browser);
  const elder = await elderCtx.newPage();
  await elder.goto(`${BASE_URL}/elder`);

  // Two steps, so a stray tap cannot alert the family.
  await elder.getByTestId("sos").click();
  await expect(elder.getByTestId("sos-confirm")).toBeVisible();
  await elder.getByTestId("sos-yes").click();
  await expect(elder.getByTestId("alert-status")).toContainText(/trying to send the alert.*don't know yet whether it arrived/);
  await expect(elder.getByTestId("alert-status")).toContainText("112");
  await expect(elder.getByTestId("alert-status")).not.toContainText(/help is (coming|on the way)/i); // the screen is English, so the line is too

  const caregiver = await caregiverCtx.newPage();
  await caregiver.goto(`${BASE_URL}/caregiver`);
  await expect(caregiver.getByTestId("alert")).toBeVisible();
  await expect(caregiver.getByTestId("alert-title")).toContainText("Pressed the alert button");
  // The page drew it, so the app records the receipt: only then is the in-app notice counted as delivered.
  await expect(caregiver.getByTestId("delivery").first()).toContainText("In this app");
  await expect(caregiver.getByTestId("delivery").first()).toContainText("Shown on their screen", { timeout: 15_000 });
  // No phone provider here, and the page says so instead of implying texts or calls.
  await expect(caregiver.getByTestId("telephony-note")).toContainText("not set up on this server");

  await caregiver.getByTestId("ack").click();
  await expect(caregiver.getByTestId("alert-acked")).toContainText("does not mean help is on the way");
  await expect(elder.getByTestId("alert-status")).toContainText(/has seen the alert.*does not mean help is on the way/, { timeout: 15_000 });

  const [row] = await sql`select state, acknowledged_by is not null as by from alerts`;
  expect(row).toEqual({ state: "acknowledged", by: true });
  // Only the alert's own notices: a scheduled medicine reminder's "no response" notice may exist at some hours of the day.
  const states = await sql`select channel, state from notifications where kind = 'alert' and alert_id is not null order by channel`;
  expect(states).toEqual([{ channel: "in_app", state: "acknowledged" }]);
});

test("an emergency typed to the voice screen raises an alert with no model or voice provider reachable, and another household sees nothing", async ({ browser }) => {
  const { caregiverCtx, elderCtx } = await pairHousehold(browser);
  const res = await elderCtx.request.post(`${VOICE_UI_BASE_URL}/api/voice/turn`, { headers: { origin: VOICE_UI_BASE_URL, "idempotency-key": "e2e-emergency-0001" }, data: { text: "నాకు ఛాతీ నొప్పి గా ఉంది" } });
  expect(res.status()).toBe(200);
  expect(await res.json()).toMatchObject({ guidance: "fixed", alert: { familyAlerted: true, duplicate: false } });
  expect((await sql`select source, urgent_kind from alerts`)).toEqual([{ source: "spoken", urgent_kind: "chest" }]);

  const caregiver = await caregiverCtx.newPage();
  await caregiver.goto(`${BASE_URL}/caregiver`);
  await expect(caregiver.getByTestId("alert-title")).toContainText("Asked for urgent help by voice");

  // A caregiver of another household has no way to see or acknowledge it.
  const strangerCtx = await browser.newContext();
  await strangerCtx.request.post(`${BASE_URL}/api/demo`, { headers: origin });
  const alertId = (await sql`select id from alerts`)[0].id;
  const list = await (await strangerCtx.request.get(`${BASE_URL}/api/alerts`)).json();
  expect(list.alerts.every((a: { id: string }) => a.id !== alertId)).toBe(true);
  expect((await strangerCtx.request.post(`${BASE_URL}/api/alerts/${alertId}/ack`, { headers: origin })).status()).toBe(404);
  // The elder cannot acknowledge their own alert, and a caregiver cannot press the SOS button.
  expect((await elderCtx.request.post(`${BASE_URL}/api/alerts/${alertId}/ack`, { headers: origin })).status()).toBe(403);
  expect((await caregiverCtx.request.post(`${BASE_URL}/api/alerts`, { headers: origin })).status()).toBe(403);
});

test("a caregiver saves their own number in international format only", async ({ browser }) => {
  const { caregiverCtx } = await pairHousehold(browser);
  const page = await caregiverCtx.newPage();
  await page.goto(`${BASE_URL}/caregiver#alerts-heading`);
  await page.getByTestId("phone-details").locator("summary").click();
  await page.getByTestId("phone-input").fill("9876543210");
  await page.getByTestId("phone-save").click();
  await expect(page.getByTestId("phone-note")).toContainText("international format");
  await page.getByTestId("phone-input").fill("+919876543210");
  await page.getByTestId("phone-save").click();
  await expect(page.getByTestId("phone-note")).toHaveText("Saved.");
  expect((await sql`select phone from users where role = 'caregiver'`)[0].phone).toBe("+919876543210");
});

test("a due medicine reminder is created by the scheduler tick with no page open, appears on the elder's screen, and is recorded as shown only then", async ({ browser, request }) => {
  const { elderCtx } = await pairHousehold(browser);
  // Move the morning medicines' time to two minutes ago on the household clock (India), so it is due now.
  await sql`update medication_slots set due_time = ((now() at time zone 'Asia/Kolkata')::time - interval '2 minutes')::time where slot = 'morning'`;
  const [{ hour }] = await sql`select extract(hour from (now() at time zone 'Asia/Kolkata'))::int as hour`;
  test.skip(hour < 1, "too close to midnight for a time two minutes ago to fall on the same day");
  const tick = await request.post(`${BASE_URL}/api/internal/tick`, { headers: { authorization: "Bearer e2e-cron-secret" } });
  const tickBody = await tick.json();
  // If this ever fails in a full run, the message carries the evidence: the tick's own answer, the slots as stored, and both clocks.
  const why = async () => JSON.stringify({ tickBody, slots: await sql`select slot, due_time from medication_slots order by slot`, prompts: await sql`select kind, slot, state, local_date from proactive_prompts`, households: await sql`select timezone, expires_at from households`, dbNow: (await sql`select now() as n`)[0].n, nodeNow: new Date().toISOString() });
  expect(tickBody.prompts.created, tickBody.prompts.created >= 1 ? "" : await why()).toBeGreaterThanOrEqual(1);
  // Always the morning prompt this test made due: an unordered [0] could pick a different slot's prompt on a day that has several overdue.
  expect((await sql`select state, shown_at from proactive_prompts where kind = 'medicine_reminder' and slot = 'morning'`)[0]).toMatchObject({ state: "scheduled", shown_at: null });

  await elderCtx.request.post(`${BASE_URL}/api/elder/setup`, { headers: { origin: BASE_URL }, data: { onboarded: true } });
  const page = await elderCtx.newPage();
  await page.goto(`${BASE_URL}/elder`);
  await expect(page.getByTestId("prompt-text").first()).toContainText("BP tablet");
  await expect.poll(async () => (await sql`select state from proactive_prompts where kind = 'medicine_reminder' and slot = 'morning'`)[0].state).toBe("shown");
  expect((await sql`select count(*)::int as n from conversation_turns where role = 'assistant'`)[0].n).toBeGreaterThanOrEqual(1);
  // The elder can switch AVoiceAway's initiative off.
  await page.goto(`${BASE_URL}/elder/settings`);
  await page.getByTestId("proactive-toggle").getByRole("checkbox").uncheck();
  await expect.poll(async () => (await sql`select count(*)::int as n from consents where kind = 'proactive_off' and revoked_at is null`)[0].n).toBe(1);
});

// Needs Postgres (run on Windows): the Talk button must stay fully above the emergency bar while an alert status is showing.
test("on a small phone the Talk button never overlaps the emergency alert status", async ({ browser }) => {
  test.setTimeout(90_000); // three phone sizes, each with a real SOS press: about 33 s here, over the 30 s default (v6; no assertion changed)
  const { elderCtx } = await pairHousehold(browser);
  const cookies = await elderCtx.cookies();
  for (const [width, height] of [[360, 640], [320, 568], [390, 844]] as const) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    await ctx.addCookies(cookies);
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/elder`);
    await page.getByTestId("sos").click();
    await page.getByTestId("sos-yes").click();
    await expect(page.getByTestId("alert-status")).toBeVisible();
    const talk = (await page.getByTestId("talk").boundingBox())!;
    const bar = (await page.getByTestId("alert-section").boundingBox())!;
    expect(talk.y + talk.height, `${width}x${height}`).toBeLessThanOrEqual(bar.y + 1);
    // The emergency controls are never clipped or covered: both are fully inside the screen and the status text is reachable by keyboard.
    for (const box of [await page.getByRole("link", { name: /112/ }).first().boundingBox(), await page.getByTestId("sos").boundingBox()]) {
      expect(box!.y + box!.height, `${width}x${height}`).toBeLessThanOrEqual(height);
      expect(box!.y).toBeGreaterThanOrEqual(bar.y - 1);
    }
    expect(await page.getByTestId("alert-status").locator("xpath=..").getAttribute("tabindex")).toBe("0");
    await ctx.close();
  }
});
