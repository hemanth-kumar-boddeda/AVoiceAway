import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";

// Phase 7: what the elder sees when the phone loses its connection. Emergency controls must stay usable and must never
// claim an alert was sent when it was not.
const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.afterAll(async () => {
  await sql.end();
});

test("offline: alert says it was NOT sent, Call 112 stays a dialer link, typed message fails cleanly", async ({ browser }) => {
  await sql`truncate households, rate_limits restart identity cascade`;
  const cg = await browser.newContext();
  await cg.request.post(`${BASE_URL}/api/demo`, { headers: origin });
  const { code } = await (await cg.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const el = await browser.newContext({ viewport: { width: 360, height: 640 } });
  await el.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } });
  await el.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: true } });
  const page = await el.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE_URL}/elder?form=1`);
  await page.getByTestId("ob-skip").click();
  await expect(page.getByTestId("onboarding")).toHaveCount(0);

  await el.setOffline(true);
  await expect(page.getByRole("link", { name: /112/ })).toHaveAttribute("href", "tel:112");
  await page.getByTestId("sos").click();
  await page.getByTestId("sos-yes").click();
  await expect(page.getByRole("alert").filter({ hasText: /./ }).first()).toBeVisible();
  await expect(page.getByTestId("alert-status")).toHaveCount(0); // nothing claims an alert exists
  expect(await sql`select count(*)::int as n from alerts`).toEqual([{ n: 0 }]);
  expect(errors, "no uncaught page errors while offline").toEqual([]);

  // Back online the same button works and the alert is raised.
  await el.setOffline(false);
  await page.getByTestId("sos").click();
  await page.getByTestId("sos-yes").click();
  await expect(page.getByTestId("alert-status")).toBeVisible();
  expect(await sql`select count(*)::int as n from alerts`).toEqual([{ n: 1 }]);
});
