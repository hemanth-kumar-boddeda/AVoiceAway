import { expect, test, type Browser, type Page } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL, VOICE_UI_BASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => {} });
const origin = { origin: BASE_URL };
test.afterAll(async () => {
  await sql.end();
});

async function pair(browser: Browser, width = 390, height = 844, onboarded = false) {
  await resetDatabase(sql);
  const cg = await browser.newContext({ viewport: { width, height } });
  await cg.request.post(`${BASE_URL}/api/demo`, { headers: origin });
  const { code } = await (await cg.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const el = await browser.newContext({ viewport: { width, height } });
  await el.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code } });
  await el.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: true } });
  if (onboarded) await el.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { onboarded: true } });
  return { cg, el };
}

type Row = { text: string; ratio: number; need: number };

/** Measures the rendered contrast of every visible text node against the colour actually behind it. */
async function measure(page: Page): Promise<Row[]> {
  return page.evaluate(() => {
    type C = { r: number; g: number; b: number; a: number };
    const parse = (c: string): C | null => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    };
    const lum = (c: { r: number; g: number; b: number }) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const over = (top: C, bottom: { r: number; g: number; b: number }) => ({
      r: top.r * top.a + bottom.r * (1 - top.a),
      g: top.g * top.a + bottom.g * (1 - top.a),
      b: top.b * top.a + bottom.b * (1 - top.a),
    });
    const bgOf = (el: Element): { r: number; g: number; b: number } | null => {
      const layers: C[] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        // Gradients are covered by the stylesheet pair test.
        if (e !== document.body && e !== document.documentElement && cs.backgroundImage !== "none") return null;
        const c = parse(cs.backgroundColor);
        if (c && c.a > 0) layers.push(c);
        if (c && c.a === 1) break;
      }
      let base = { r: 255, g: 255, b: 255 };
      for (const l of layers.reverse()) base = over(l, base);
      return base;
    };
    const out: Row[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.nodeValue ?? "").trim();
      const el = n.parentElement;
      if (!text || !el || el.closest("canvas, script, style, [aria-hidden='true']")) continue;
      const cs = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (cs.visibility === "hidden" || cs.display === "none" || rect.width === 0 || rect.height === 0) continue;
      const control = el.closest("button, input, select") as HTMLButtonElement | null;
      if (control?.disabled) continue; // inactive controls are exempt
      const bg = bgOf(el);
      const fgRaw = parse(cs.color);
      if (!bg || !fgRaw) continue;
      const fg = fgRaw.a < 1 ? over(fgRaw, bg) : fgRaw;
      const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      out.push({ text: text.slice(0, 40), ratio: (hi + 0.05) / (lo + 0.05), need: large ? 3 : 4.5 });
    }
    return out;
  });
}
const failures = (rows: Row[]) => rows.filter((r) => r.ratio < r.need).map((r) => `${r.text} ${r.ratio.toFixed(2)}<${r.need}`);

test("rendered text meets WCAG contrast in dark and light, on the elder and caregiver screens", async ({ browser }) => {
  const { cg, el } = await pair(browser);
  await el.request.post(`${BASE_URL}/api/alerts`, { headers: origin });
  const results: string[] = [];
  const targets = [
    { ctx: el, url: `${VOICE_UI_BASE_URL}/elder?form=1`, name: "elder" },
    { ctx: cg, url: `${BASE_URL}/caregiver`, name: "caregiver" },
  ];
  for (const { ctx, url, name } of targets) {
    for (const theme of ["dark", "light"] as const) {
      const page = await ctx.newPage();
      await page.addInitScript((t) => localStorage.setItem("avoiceaway-theme", t), theme);
      await page.goto(url);
      if (name === "elder") await page.getByTestId("ob-start").click();
      await page.waitForTimeout(600);
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
      const rows = await measure(page);
      expect(rows.length, `${name} ${theme} texts measured`).toBeGreaterThanOrEqual(10);
      expect(failures(rows), `${name} ${theme}`).toEqual([]);
      results.push(`${name} ${theme}: ${rows.length} text runs, lowest ${Math.min(...rows.map((r) => r.ratio)).toFixed(2)}:1`);
      await page.close();
    }
  }
  console.log(results.join("\n"));
});

test("the elder screen follows the device theme by default (System); Dark, Light and System switch and are remembered", async ({ browser }) => {
  const { el } = await pair(browser);
  const page = await el.newPage();
  const surface = () => page.evaluate(() => getComputedStyle(document.querySelector(".elder-stage")!).backgroundColor);
  // System, device dark: the night-indigo voice surface.
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`${BASE_URL}/elder/settings`);
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  expect(await surface()).toBe("rgb(16, 28, 40)");
  await expect(page.getByTestId("theme-system")).toHaveAttribute("aria-pressed", "true");
  // System, device light: daylight.
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.elder)).toBe("day");
  expect(await surface()).toBe("rgb(247, 251, 254)");
  // A chosen theme beats the device and is remembered.
  await page.getByTestId("theme-dark").click();
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(16, 28, 40)");
  expect(await surface()).toBe("rgb(16, 28, 40)");
  await page.getByTestId("theme-system").click();
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem("avoiceaway-theme"))).toBeNull();
  expect(await page.evaluate(() => document.documentElement.dataset.elder)).toBe("day");
});

test("essential controls switch to Telugu, Hindi and English, and the emergency controls stay in view", async ({ browser }) => {
  test.setTimeout(60_000); // v6: this walks three languages with a fresh pairing and took 29 s of the default 30 s; the assertions are unchanged
  const { el } = await pair(browser, 360, 640, true);
  const page = await el.newPage();
  await page.goto(`${VOICE_UI_BASE_URL}/elder`);
  await expect(page.getByRole("button", { name: "Talk" })).toBeVisible();
  await page.goto(`${VOICE_UI_BASE_URL}/elder/settings`);
  await page.getByTestId("lang-te-IN").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "te-IN");
  await page.goto(`${VOICE_UI_BASE_URL}/elder`);
  await expect(page.getByRole("link", { name: "112కి ఫోన్ చేయండి" })).toHaveAttribute("href", "tel:112");
  await expect(page.getByRole("button", { name: "మాట్లాడండి" })).toBeEnabled();
  await expect(page.getByTestId("sos")).toHaveText("కుటుంబానికి తెలియజేయండి");
  await expect(page.getByTestId("voice-status")).toContainText("మాట్లాడండి");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("నమస్కారం");
  await page.goto(`${VOICE_UI_BASE_URL}/elder/settings`);
  await page.getByTestId("lang-hi-IN").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi-IN");
  await page.goto(`${VOICE_UI_BASE_URL}/elder`);
  await expect(page.getByRole("link", { name: "112 पर कॉल करें" })).toBeVisible();
  await expect(page.getByTestId("sos")).toHaveText("परिवार को बताएँ");
  // Both stay fully on screen in every language, at the smallest phone size, without scrolling.
  for (const code of ["te-IN", "hi-IN", "en-IN"]) {
    await page.goto(`${VOICE_UI_BASE_URL}/elder/settings`); // the language buttons live in Settings now
    await page.getByTestId(`lang-${code}`).click();
    await expect(page.getByTestId(`lang-${code}`)).toHaveAttribute("aria-pressed", "true");
    await page.goto(`${VOICE_UI_BASE_URL}/elder`);
    const vp = page.viewportSize()!;
    for (const box of [await page.getByRole("link", { name: /112/ }).first().boundingBox(), await page.getByTestId("sos").boundingBox()]) {
      expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
      expect(box!.height).toBeGreaterThanOrEqual(48);
    }
  }
  expect(await (await el.request.get(`${BASE_URL}/api/elder/setup`)).json()).toMatchObject({ language: "en-IN" });
});

test("no sideways scrolling on any phone or tablet width, in every language", async ({ browser }) => {
  const { el } = await pair(browser);
  for (const [w, h] of [[320, 568], [360, 640], [390, 844], [768, 1024]] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    await ctx.addCookies(await el.cookies());
    const page = await ctx.newPage();
    for (const code of ["te-IN", "hi-IN"]) {
      await el.request.post(`${BASE_URL}/api/elder/setup`, { headers: origin, data: { language: code } });
      await page.goto(`${VOICE_UI_BASE_URL}/elder?form=1`);
      await page.getByTestId("ob-start").click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${w}px ${code}`).toBe(true);
    }
    await ctx.close();
  }
});

test("onboarding language rows show each language in its own script, with a hello and a preview", async ({ browser }) => {
  const { el } = await pair(browser);
  const page = await el.newPage();
  await page.goto(`${BASE_URL}/elder?form=1`);
  await page.getByTestId("ob-start").click();
  await expect(page.getByTestId("ob-lang-te-IN")).toContainText("తెలుగు");
  await expect(page.getByTestId("ob-lang-hi-IN")).toContainText("हिन्दी");
  await expect(page.getByTestId("ob-lang-te-IN")).toContainText("నమస్కారం");
  // No voice service here: a preview must say so, never fake a sound.
  await page.getByTestId("ob-preview-hi-IN").click();
  await expect(page.getByTestId("ob-note")).toBeVisible();
  await page.getByTestId("ob-lang-te-IN").click();
  await expect(page.getByTestId("onboarding")).toContainText("మీరు ఎక్కువగా ఏ భాష మాట్లాడతారు?");
  // Personalised addressing is previewed with the elder's own name.
  await page.getByTestId("ob-next").click();
  await page.getByTestId("ob-next").click();
  await page.getByTestId("ob-next").click();
  await expect(page.getByTestId("ob-address-respectful")).toContainText("నమస్కారం, Lakshmi గారు");
  await expect(page.getByTestId("ob-address-amma")).toContainText("నమస్కారం అమ్మా");
});

test("rendered text meets WCAG contrast on every elder screen, in ivory and dark", async ({ browser }) => {
  const { el } = await pair(browser, 390, 844, true);
  const bad: string[] = [];
  for (const route of ["/elder", "/elder/more", "/elder/day", "/elder/memory", "/elder/voice", "/elder/sharing", "/elder/settings"]) {
    for (const theme of ["light", "dark"] as const) {
      const page = await el.newPage();
      await page.addInitScript((t) => localStorage.setItem("avoiceaway-theme", t), theme);
      await page.goto(`${VOICE_UI_BASE_URL}${route}`);
      await page.waitForTimeout(400);
      const rows = await measure(page);
      expect(rows.length, `${route} ${theme} texts measured`).toBeGreaterThan(3);
      bad.push(...failures(rows).map((f) => `${route} ${theme}: ${f}`));
      await page.close();
    }
  }
  expect(bad).toEqual([]);
});
