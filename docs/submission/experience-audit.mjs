// Read-only experience audit of the running demo app (synthetic household). Prints facts; changes nothing.
// Usage: PLAYWRIGHT_CHANNEL=msedge node docs/submission/experience-audit.mjs   (demo server on DEMO_URL, default http://localhost:3300)
import { chromium, devices } from "playwright";
const URL_ = process.env.DEMO_URL ?? "http://localhost:3300";
const b = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "msedge" });
const cg = await (await b.newContext()).newPage();
await cg.goto(URL_ + "/");
await cg.getByRole("button", { name: "Start synthetic demo as caregiver" }).click();
await cg.waitForURL(/caregiver/);
await cg.getByRole("button", { name: /Pair Lakshmi/ }).click();
const code = (await cg.getByTestId("invite-code-elder").textContent()).trim();
const ctx = await b.newContext({ ...devices["Pixel 7"], permissions: ["microphone"] });
const el = await ctx.newPage();
await el.goto(URL_ + "/");
await el.getByLabel("Pairing code").fill(code);
await el.getByRole("button", { name: "Pair this device" }).click();
await el.waitForURL(/elder/);
await el.waitForTimeout(1500);
const audit = async (label) => {
  const r = await el.evaluate(() => {
    const vis = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.visibility !== "hidden" && s.display !== "none" && r.width > 0 && r.height > 0; };
    const ctl = [...document.querySelectorAll("button, a[href], input, select, textarea, [role=button]")].filter(vis);
    const small = ctl.map((e) => { const r = e.getBoundingClientRect(); return { t: (e.getAttribute("aria-label") || e.textContent || e.id || e.tagName).trim().slice(0, 28), w: Math.round(r.width), h: Math.round(r.height) }; }).filter((x) => x.w < 44 || x.h < 44);
    const sizes = [...document.querySelectorAll("p, span, label, small, li, button")].filter(vis).filter((e) => e.textContent.trim()).map((e) => parseFloat(getComputedStyle(e).fontSize));
    const noName = ctl.filter((e) => !(e.getAttribute("aria-label") || e.textContent.trim() || (e.labels && e.labels.length) || e.getAttribute("placeholder"))).length;
    return { controls: ctl.length, under44: small, minFontPx: Math.min(...sizes), htmlLang: document.documentElement.lang, hScroll: document.documentElement.scrollWidth > innerWidth, liveRegions: document.querySelectorAll("[aria-live],[role=status],[role=alert]").length, unnamedControls: noName, h1: document.querySelectorAll("h1").length };
  });
  console.log(label, JSON.stringify(r));
};
await audit("elder-onboarding");
const consent = el.getByRole("button", { name: "Yes, share with my family" });
if (await consent.count()) await consent.click();
await el.waitForTimeout(1500);
await audit("elder-home");
for (const [lang, name] of [["hi", /हिन्दी|Hindi/], ["te", /తెలుగు|Telugu/]]) {
  const btn = el.locator(`button[lang="${lang}"]`).first();
  if (await btn.count()) { await btn.click(); await el.waitForTimeout(1200); await audit("elder-" + lang); }
}
// failure recovery: voice path with a placeholder speech key must say so in plain words and keep typing usable
await el.locator("#typed-message").fill("Hello AVoiceAway");
await el.getByRole("button", { name: /^(Send|పంపండి|भेजें)$/ }).click();
await el.getByTestId("reply").waitFor({ timeout: 45000 });
console.log("typed reply ok:", (await el.getByTestId("reply").textContent()).trim().slice(0, 90));
await b.close();
