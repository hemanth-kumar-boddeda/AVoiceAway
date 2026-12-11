import { expect, test } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

// Bottom navigation: caregiver phones get section tabs (desktop keeps the sidebar); elder phones get Talk / My day / More.
const origin = { origin: BASE_URL };
test.beforeEach(async () => {
  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
  await resetDatabase(sql);
  await sql.end();
});

test("caregiver: bottom tabs on a phone mark the section in view; sidebar replaces them on desktop", async ({ page }) => {
  await page.request.post(`${BASE_URL}/api/demo`, { headers: origin });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/caregiver");
  const tabs = page.getByTestId("caregiver-tabs");
  await expect(tabs).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  for (const a of await tabs.getByRole("link").all()) expect((await a.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await tabs.getByRole("link", { name: "Devices" }).click();
  await expect(tabs.getByRole("link", { name: "Devices" })).toHaveAttribute("aria-current", "location");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(tabs.locator("[aria-current]")).toHaveCount(1);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(tabs).toBeHidden();
  await expect(page.getByRole("navigation", { name: "On this page" })).toBeVisible();
});

test("elder: bottom navigation reaches My day and More with the emergency row still on screen", async ({ page, browser }) => {
  const cg = await browser.newContext();
  await cg.request.post(`${BASE_URL}/api/demo`, { headers: origin });
  const { code } = await (await cg.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  await page.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } });
  await page.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true } });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/elder");
  const nav = page.getByTestId("elder-nav");
  await expect(nav.getByRole("link", { name: "Talk" })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "My day" }).click();
  await expect(page).toHaveURL(/\/elder\/day$/);
  await expect(page.getByTestId("nav-day")).toHaveAttribute("aria-current", "page");
  for (const id of ["nav-talk", "nav-day", "nav-more"]) expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const bar = await page.getByTestId("alert-section").boundingBox();
  const n = await nav.boundingBox();
  expect(bar!.y + bar!.height).toBeLessThanOrEqual(n!.y + 1); // the emergency row sits above the nav, never covered by it
  await page.getByTestId("nav-more").click();
  await expect(page.getByTestId("nav-more")).toHaveAttribute("aria-current", "page");
  await page.getByTestId("more-settings").click();
  await expect(page.getByTestId("nav-more")).toHaveAttribute("aria-current", "page");
});
