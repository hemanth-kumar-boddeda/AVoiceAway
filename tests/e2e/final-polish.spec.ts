import { expect, test, type Locator, type Page } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
const SHOTS = "docs/phase-reports/screens-ux/polish";
test.afterAll(async () => {
  await sql.end();
});

// Scrolled into view, the control's own centre must be what a finger hits (nothing pinned on top of it).
const unobstructed = async (l: Locator) => {
  await l.scrollIntoViewIfNeeded();
  expect(
    await l.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }),
  ).toBe(true);
};

for (const width of [360, 390]) {
  test(`final polish at ${width}px`, async ({ browser }) => {
    await resetDatabase(sql);
    const viewport = { width, height: 800 };
    const cg = await browser.newContext({ viewport });
    expect((await cg.request.post(`${BASE_URL}/api/demo`, { headers: origin, data: { kind: "fresh" } })).status()).toBe(201);
    const { code } = await (await cg.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
    const el = await browser.newContext({ viewport });
    const elder = await el.newPage();
    await elder.goto(`${BASE_URL}/pair`);
    await elder.getByRole("textbox").first().fill(code);
    await elder.locator("form button").last().click();
    await expect(elder).toHaveURL(/\/elder$/);
    const shot = async (page: Page, name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${SHOTS}/${name}-${width}.png` });
    };
    await shot(elder, "elder");

    // Consent: translation beside the recorded English, and the agree button is never under the emergency row.
    for (const lang of ["te-IN", "hi-IN"]) {
      expect((await el.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { language: lang } })).ok()).toBe(true);
      await elder.goto(`${BASE_URL}/elder/sharing`);
      await expect(elder.getByTestId("consent-translation")).toBeVisible();
      await expect(elder.getByTestId("consent-text")).toContainText("AVoiceAway will share what you tell it");
      await shot(elder, `sharing-${lang}`);
      await unobstructed(elder.locator(".sub-body button").first());
    }
    expect((await el.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: true } })).ok()).toBe(true);

    // The alert line follows the screen language, also while the spoken language differs.
    expect((await el.request.post(`${BASE_URL}/api/alerts`, { headers: origin })).status()).toBe(201);
    for (const [lang, script] of [["hi-IN", /[ऀ-ॿ]/], ["en-IN", /family/]] as const) {
      await sql`update users set ui_language = ${lang}, preferred_language = 'te-IN' where role = 'elder'`;
      await elder.goto(`${BASE_URL}/elder`);
      await expect(elder.getByTestId("alert-status")).toHaveText(script);
      await expect(elder.getByTestId("alert-status")).toHaveAttribute("lang", lang);
    }
    await shot(elder, "elder-alert");

    // The setup form's controls stay reachable with an open alert in the bar.
    await elder.goto(`${BASE_URL}/elder?form=1`);
    await unobstructed(elder.getByTestId("ob-skip").or(elder.locator(".sub-body button").last()).first());
    await shot(elder, "form-alert");
    await elder.locator(".sub-body button").first().click(); // Start
    for (let i = 0; i < 4; i++) await elder.getByTestId("ob-next").click();
    for (const id of ["ob-share-yes", "ob-share-no", "ob-done"]) await unobstructed(elder.getByTestId(id));
    await shot(elder, "form-consent-alert");

    const caregiver = await cg.newPage();
    await caregiver.goto(`${BASE_URL}/caregiver`);
    await expect(caregiver.getByTestId("delivery").first()).toContainText("Shown on their screen", { timeout: 15_000 });
    await expect(caregiver.getByTestId("no-external")).toBeVisible();
    await shot(caregiver, "caregiver");

    const visitor = await (await browser.newContext({ viewport, isMobile: true, hasTouch: true })).newPage();
    await visitor.goto(`${BASE_URL}/`);
    await shot(visitor, "landing");
    await visitor.goto(`${BASE_URL}/experience`);
    await expect(visitor.getByTestId("pair-make")).toBeVisible();
    await expect(visitor.getByTestId("xp-restart")).toBeHidden();
    await expect(visitor.getByTestId("xp-intro")).toHaveCount(0);
    await shot(visitor, "experience");
    await visitor.getByTestId("xp-start").click();
    await expect(visitor.frameLocator('[data-testid="frame-elder"]').getByTestId("sos")).toBeVisible({ timeout: 20_000 });
    await visitor.getByTestId("frame-elder").scrollIntoViewIfNeeded();
    await shot(visitor, "experience-started");
    await visitor.goto(`${BASE_URL}/experience?cam=1`);
    await expect(visitor.getByTestId("xp-restart")).toBeVisible();
  });
}
