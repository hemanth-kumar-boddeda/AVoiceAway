// Acceptance check: do confirmed medicine reports, corrections and wellness notes survive a caregiver page reload, an app
// restart and a database restart? Runs against the RUNNING Docker stack (real Gemini, real PostgreSQL). Synthetic data only.
//   node scripts/verify-persistence.mjs
// Elder turns are typed (no microphone). Writes docs/phase-reports/phase-4-persistence.json. Keys are never printed.
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.AVOICEAWAY_URL ?? "http://127.0.0.1:3000";
const origin = { origin: BASE };
const json = { "content-type": "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const steps = [];
const record = (name, ok, detail = "") => { steps.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`); };

const browser = await chromium.launch({ channel: "msedge" });
const cgCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const elCtx = await browser.newContext();
for (;;) {
  const d = await cgCtx.request.post(`${BASE}/api/demo`, { headers: origin });
  if (d.status() === 201) break;
  if (d.status() !== 429) throw new Error(`demo ${d.status()}`);
  const wait = Number(d.headers()["retry-after"] ?? 60) + 2;
  console.log(`demo rate limit, waiting ${wait}s`);
  await sleep(wait * 1000);
}
const { code } = await (await cgCtx.request.post(`${BASE}/api/invites`, { headers: origin, data: { role: "elder" } })).json();
await elCtx.request.post(`${BASE}/api/pair`, { headers: origin, data: { code } });
await elCtx.request.post(`${BASE}/api/consents`, { headers: origin, data: { granted: true } });

let n = 0;
async function say(text) {
  const key = `persist-${++n}-${Date.now()}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await elCtx.request.post(`${BASE}/api/voice/turn`, { headers: { ...origin, "idempotency-key": key }, data: { text } });
    const body = await res.json();
    if (res.status() === 502) { await sleep(25_000); continue; } // free-tier rate limit: same key, safe to retry
    return { status: res.status(), reply: body.reply, care: body.care?.kind ?? null };
  }
  return { status: 502, reply: null, care: null };
}
const dashboard = async () => (await (await cgCtx.request.get(`${BASE}/api/care/dashboard`)).json());
const view = (d) => JSON.stringify({ medications: d.medications, wellness: d.wellness?.map((w) => [w.kind, w.label, w.at]), summary: d.summary }); // the feed version is checked separately: asking a question adds one feed event by design
const diff = (a, b) => { const i = [...a].findIndex((c, k) => c !== b[k]); return i < 0 ? (a.length === b.length ? "" : `length ${a.length} vs ${b.length}`) : `first difference at ${i}: ${JSON.stringify(a.slice(Math.max(0, i - 30), i + 60))} vs ${JSON.stringify(b.slice(Math.max(0, i - 30), i + 60))}`; };
const waitHealthy = async () => { for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) return true; } catch { /* still starting */ } await sleep(2000); } return false; };

// 1. Real elder turns: report + yes, correction + yes, wellness notes.
const r1 = await say("I took my BP tablet this morning");
const r2 = await say("yes");
record("report confirmed", r1.care === "confirmation_needed" && r2.care === "recorded", `${r1.care} -> ${r2.care}`);
const r3 = await say("Sorry, I did not take the BP tablet");
const r4 = await say("yes");
record("correction confirmed", r3.care === "confirmation_needed" && r4.care === "changed", `${r3.care} -> ${r4.care}`);
let w = await say("I had two idlis for breakfast and I slept badly last night");
if (w.care !== "noted") w = await say("I have a headache today");
record("wellness note saved", w.care === "noted", String(w.care));
const before = await dashboard();
const slot = before.medications?.find((m) => m.name === "BP tablet")?.slots[0];
record("dashboard shows the corrected report", slot?.state === "reported_not_taken" && slot.history.length === 1, `${slot?.state}, history ${slot?.history.length}`);
record("dashboard shows wellness notes", (before.wellness?.length ?? 0) >= 1, `${before.wellness?.length} note(s)`);
const baseline = view(before);

// 2. Caregiver page reload.
const page = await cgCtx.newPage();
await page.goto(`${BASE}/caregiver`);
await page.getByTestId("summary").waitFor();
const shown = await page.getByTestId("summary").innerText();
await page.reload();
await page.getByTestId("summary").waitFor();
const afterReload = await page.getByTestId("summary").innerText();
record("page reload shows the same summary", shown === afterReload && afterReload.includes("corrected"), "summary text identical");
record("page reload shows the corrected state and notes", (await page.getByTestId("slot-BP tablet-morning").getAttribute("data-state")) === "reported_not_taken" && (await page.getByTestId("wellness-list").count()) === 1);
record("dashboard data identical after reload", view(await dashboard()) === baseline);

// 3. Application restart (the app container only; the database keeps running).
execSync("docker compose restart app", { stdio: "ignore" });
record("app restarted and healthy", await waitHealthy());
const afterApp = await dashboard();
record("same caregiver session still works after app restart", Boolean(afterApp.medications), "no sign-in needed");
record("records identical after app restart", view(afterApp) === baseline);
await page.reload();
await page.getByTestId("summary").waitFor();
record("page after app restart shows the same summary", (await page.getByTestId("summary").innerText()) === shown);
const versionBefore = (await dashboard()).version;
const q = await say("did I take my BP tablet today?");
record("the question added exactly one feed event and changed no record", (await dashboard()).version === versionBefore + 1);
record("elder's history question answered from the records after the restart", q.care === "answered" && /did not take/.test(q.reply ?? ""), q.reply ?? "");

// 4. Database restart.
execSync("docker compose restart db", { stdio: "ignore" });
await sleep(4000);
record("app healthy after database restart", await waitHealthy());
let afterDb;
for (let i = 0; i < 15; i++) { try { afterDb = await dashboard(); if (afterDb.medications) break; } catch { /* reconnecting */ } await sleep(2000); }
record("records identical after database restart", Boolean(afterDb) && view(afterDb) === baseline, afterDb && view(afterDb) !== baseline ? diff(baseline, view(afterDb)) : "");

// 5. Whole stack down and up (volumes kept).
execSync("docker compose stop app db", { stdio: "ignore" });
execSync("docker compose up -d db app", { stdio: "ignore" });
record("stack healthy after full stop and start", await waitHealthy());
let afterAll;
for (let i = 0; i < 15; i++) { try { afterAll = await dashboard(); if (afterAll.medications) break; } catch { /* starting */ } await sleep(2000); }
record("records identical after a full stop and start", Boolean(afterAll) && view(afterAll) === baseline, afterAll && view(afterAll) !== baseline ? diff(baseline, view(afterAll)) : "");
await page.reload();
await page.getByTestId("summary").waitFor({ timeout: 20_000 });
record("page shows the same summary after a full stop and start", (await page.getByTestId("summary").innerText()) === shown);

await browser.close();
const failed = steps.filter((s) => !s.ok);
writeFileSync("docs/phase-reports/phase-4-persistence.json", JSON.stringify({ ranAt: new Date().toISOString(), method: "Docker Compose stack, real Gemini, typed elder turns, Playwright caregiver page", passed: steps.length - failed.length, failed: failed.length, steps }, null, 2));
console.log(`\n${steps.length - failed.length} passed, ${failed.length} failed`);
process.exit(failed.length ? 1 : 0);
