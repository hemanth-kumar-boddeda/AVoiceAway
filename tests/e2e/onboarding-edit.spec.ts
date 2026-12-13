import { expect, test, type Browser } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

// The keyless manual setup: skipping, reopening from the menu, the optional name, and what the family then sees.
const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.afterAll(async () => {
  await sql.end();
});

async function freshHousehold(browser: Browser) {
  await resetDatabase(sql);
  const cg = await browser.newContext();
  expect((await cg.request.post(`${BASE_URL}/api/demo`, { headers: origin, data: { kind: "fresh" } })).status()).toBe(201);
  const { code } = await (await cg.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const el = await browser.newContext();
  const elder = await el.newPage();
  await elder.goto(`${BASE_URL}/pair`);
  await elder.getByRole("textbox").first().fill(code);
  await elder.locator("form button").last().click();
  await expect(elder).toHaveURL(/\/elder$/);
  await elder.getByTestId("pick-en-IN").click(); // first run: the language picker comes before setup
  return { caregiver: await cg.newPage(), elder, el };
}

test("setup skipped, then reopened from the menu: name and consent reach the family and are kept", async ({ browser }) => {
  const { caregiver, elder } = await freshHousehold(browser);
  await elder.getByTestId("setup-form-link").click();
  await elder.getByTestId("ob-skip").click(); // "Not now"
  await expect(elder).toHaveURL(/\/elder$/);
  await caregiver.goto(`${BASE_URL}/caregiver`);
  await expect(caregiver.getByRole("heading", { level: 1 })).toHaveText("Your family connection"); // round-4 copy for an unnamed elder (c318a73)
  await expect(caregiver.getByTestId("consent-pending")).toBeVisible(); // skipping granted nothing

  await elder.getByTestId("menu-link").click();
  await elder.getByTestId("more-setup").click();
  await elder.getByTestId("ob-start").click();
  for (let i = 0; i < 3; i++) await elder.getByTestId("ob-next").click();
  await elder.getByTestId("ob-name").fill("12345");
  await elder.getByTestId("ob-next").click();
  await expect(elder.getByTestId("ob-note")).toBeVisible(); // refused, and the step stays
  await elder.getByTestId("ob-name").fill("Savitri");
  await elder.getByTestId("ob-next").click();
  await elder.getByTestId("ob-share-yes").click();
  await expect(elder.getByTestId("ob-share-yes")).toHaveAttribute("aria-pressed", "true");
  await elder.getByTestId("ob-done").click();
  await expect(elder).toHaveURL(/\/elder$/);
  await expect(elder.getByRole("heading", { level: 1 })).toContainText("Savitri");
  await caregiver.reload();
  await expect(caregiver.getByRole("heading", { level: 1 })).toHaveText("Savitri");

  // Opening setup again shows what was saved; leaving it changes nothing.
  await elder.goto(`${BASE_URL}/elder?form=1`);
  await elder.getByTestId("ob-start").click();
  for (let i = 0; i < 3; i++) await elder.getByTestId("ob-next").click();
  await expect(elder.getByTestId("ob-name")).toHaveValue("Savitri");
  await elder.getByTestId("ob-next").click();
  await expect(elder.getByTestId("ob-share-yes")).toHaveAttribute("aria-pressed", "true");
  await elder.getByTestId("ob-skip").click();
  await expect(elder).toHaveURL(/\/elder$/);
  await elder.goto(`${BASE_URL}/elder/sharing`);
  await expect(elder.getByTestId("consent-state")).toContainText("You are sharing");
});
