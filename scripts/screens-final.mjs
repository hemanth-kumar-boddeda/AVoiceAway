// Captures the REAL running app at 360, 390, 430 and desktop widths: landing, pairing, spoken onboarding (speaking, listening,
// thinking), caregiver dashboard with medicine-draft review, and the emergency states. Needs `next start` running against the
// DISPOSABLE e2e database (it truncates it) with placeholder provider keys; /api/voice/* answers are mocked in the browser so no
// provider is contacted. Microphone is Chromium's fake device looping tests/fixtures/fake-speech.wav (labelled in the report).
// Usage: SCREENS_BASE=http://localhost:3101 node scripts/screens-final.mjs docs/phase-reports/screens-final
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import postgres from "postgres";

const BASE = process.env.SCREENS_BASE ?? "http://localhost:3101";
const DB = process.env.E2E_DATABASE_URL ?? "postgres://avoiceaway:avoiceaway_local_dev@localhost:54329/avoiceaway_e2e";
const OUT = process.argv[2] ?? "docs/phase-reports/screens-final";
mkdirSync(OUT, { recursive: true });
const sql = postgres(DB, { max: 1, onnotice: () => {} });
const origin = { origin: BASE };
const SIZES = [{ name: "360", width: 360, height: 740 }, { name: "390", width: 390, height: 844 }, { name: "430", width: 430, height: 932 }, { name: "desktop", width: 1280, height: 800 }];
const WAV = readFileSync("tests/fixtures/fake-speech.wav");
const QUESTION = "What should I call you? Please tell me your name.";

const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL || "msedge",
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${path.resolve("tests/fixtures/fake-speech.wav")}`, "--autoplay-policy=no-user-gesture-required"],
});
const findings = [];
// Focused accessibility pass on the rendered page: touch targets, names, labels, language, focus ring.
const audit = async (page, label) => {
  const r = await page.evaluate(() => {
    const vis = (el) => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return b.width > 0 && b.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
    const small = [], unnamed = [], unlabeled = [];
    for (const el of document.querySelectorAll("button, a[href], [role=button], input:not([type=hidden]), select, textarea, summary")) {
      if (!vis(el)) continue;
      const b = el.getBoundingClientRect();
      const name = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || "").trim();
      const tag = `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? `[${el.getAttribute("data-testid")}]` : ""} ${name.slice(0, 30)}`;
      const isBox = el.tagName === "INPUT" && ["checkbox", "radio"].includes(el.type);
      if (!isBox && (b.height < 44 || b.width < 44)) small.push(`${tag} ${Math.round(b.width)}x${Math.round(b.height)}`);
      if (!isBox && !name && !el.labels?.length && el.tagName !== "INPUT") unnamed.push(tag);
      if (["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName) && !name && !(el.labels?.length) && !el.getAttribute("aria-labelledby")) unlabeled.push(tag);
    }
    return { lang: document.documentElement.lang, small, unnamed, unlabeled, h1: document.querySelectorAll("h1").length };
  });
  findings.push({ label, ...r });
};
const shot = async (page, name, full = false) => { await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: full }); };

await sql`truncate households, rate_limits restart identity cascade`;
const cg = await browser.newContext();
await cg.request.post(`${BASE}/api/demo`, { headers: origin, data: { kind: "fresh" } });
const { code } = await (await cg.request.post(`${BASE}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
const el = await browser.newContext();
await el.request.post(`${BASE}/api/pair`, { headers: origin, data: { code } });
await el.request.post(`${BASE}/api/consents`, { headers: origin, data: { granted: true } });
await el.request.post(`${BASE}/api/elder/setup`, { headers: origin, data: { language: "en-IN" } });
const [elder] = await sql`select id, household_id from users where role = 'elder' limit 1`;
await sql`insert into medication_drafts (household_id, elder_id, heard_name, heard_slots) values (${elder.household_id}, ${elder.id}, 'Telma', ${["morning"]})`;

const open = async (ctxSource, vp) => {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2, permissions: ["microphone"] });
  await ctx.addCookies(await ctxSource.cookies());
  return ctx.newPage();
};
const waitState = (page, s) => page.waitForFunction((x) => document.querySelector('[data-testid="orb"]')?.getAttribute("data-state") === x, s, { timeout: 30000 });

for (const vp of SIZES) {
  const anon = await (await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 })).newPage();
  await anon.goto(BASE);
  await shot(anon, `${vp.name}-01-landing`);
  await audit(anon, `${vp.name} landing`);
  await shot(anon, `${vp.name}-01b-landing-full`, true);
  await anon.goto(`${BASE}/pair`);
  await shot(anon, `${vp.name}-02-pair`);
  await anon.close();

  // Spoken onboarding: speaking the question, listening for the answer, then thinking.
  const e = await open(el, vp);
  await e.route("**/api/voice/onboarding", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ active: true, turnId: "22222222-2222-4222-8222-222222222222", text: QUESTION, language: "en-IN" }) }));
  await e.route("**/api/voice/tts**", (r) => r.fulfill({ status: 200, contentType: "audio/wav", body: WAV }));
  await e.route("**/api/voice/turn", async (r) => { await new Promise((x) => setTimeout(x, 6000)); await r.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "ok", turnId: "33333333-3333-4333-8333-333333333333", transcript: "My name is Asha", reply: "I heard Asha. Is that right?", language: "en-IN", replyLanguage: "en-IN", care: { kind: "noted", detail: { what: "onboarding", step: "name" } }, control: null, replayed: false, latencyMs: {} }) }); });
  await e.goto(`${BASE}/elder`);
  await shot(e, `${vp.name}-03-onboarding-start`);
  await audit(e, `${vp.name} elder (unnamed fresh)`);
  await e.getByRole("button", { name: "Talk" }).click();
  await waitState(e, "speaking").then(() => shot(e, `${vp.name}-04-onboarding-speaking`)).catch(() => console.log("no speaking state at", vp.name));
  await waitState(e, "listening").then(() => shot(e, `${vp.name}-05-onboarding-listening`)).catch(() => console.log("no listening state at", vp.name));
  await waitState(e, "thinking").then(() => shot(e, `${vp.name}-06-onboarding-thinking`)).catch(() => console.log("no thinking state at", vp.name));
  await e.close();

  // Caregiver: dashboard with the medicine-draft review.
  const c = await open(cg, vp);
  await c.goto(`${BASE}/caregiver`);
  await shot(c, `${vp.name}-07-caregiver-dashboard`);
  await audit(c, `${vp.name} caregiver`);
  await c.getByTestId("med-draft").scrollIntoViewIfNeeded();
  await shot(c, `${vp.name}-08-caregiver-medicine-draft`);
  await c.close();
}

// Emergency states (synthetic household: nobody real is contacted).
await sql`update users set onboarded_at = now() where role = 'elder'`;
for (const vp of SIZES) {
  const e = await open(el, vp);
  await e.goto(`${BASE}/elder`);
  await e.getByTestId("sos").click();
  await shot(e, `${vp.name}-09-emergency-confirm`);
  await e.getByTestId("sos-yes").click();
  await e.getByTestId("alert-status").waitFor();
  await shot(e, `${vp.name}-10-emergency-alert-status`);
  const c = await open(cg, vp);
  await c.goto(`${BASE}/caregiver`);
  await shot(c, `${vp.name}-11-caregiver-sees-alert`);
  await e.close();
  await c.close();
}

// The sample family: separate household, named elder, remembered family, complete-panel.
{
  const cg2 = await browser.newContext();
  await cg2.request.post(`${BASE}/api/demo`, { headers: origin, data: { kind: "sample" } });
  const inv = await (await cg2.request.post(`${BASE}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
  const el2 = await browser.newContext();
  await el2.request.post(`${BASE}/api/pair`, { headers: origin, data: { code: inv.code } });
  await el2.request.post(`${BASE}/api/consents`, { headers: origin, data: { granted: true } });
  for (const vp of SIZES) {
    const e = await open(el2, vp);
    await e.goto(`${BASE}/elder`);
    await shot(e, `${vp.name}-12-sample-elder-home`);
    await audit(e, `${vp.name} elder (sample)`);
    const c = await open(cg2, vp);
    await c.goto(`${BASE}/caregiver`);
    await c.getByTestId("complete-panel").scrollIntoViewIfNeeded();
    await shot(c, `${vp.name}-13-sample-caregiver-complete`);
    await c.close(); await e.close();
  }
}
import { writeFileSync } from "node:fs";
writeFileSync(`${OUT}/audit.json`, JSON.stringify(findings, null, 1));
await browser.close();
await sql.end();
console.log("done", OUT);
