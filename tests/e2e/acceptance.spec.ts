import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Browser, type BrowserContext, type Page } from "./fixtures";
import postgres from "postgres";
import { BASE_URL, E2E_DATABASE_URL, VOICE_UI_BASE_URL } from "../../playwright.config";
import { resetDatabase } from "./db-reset";

// Phase 4 acceptance checks, in real browsers against the production build. Care records that the voice path would write are
// inserted into PostgreSQL the way the voice path writes them (a row plus a care-feed event in one transaction), because this
// server has no AI keys. The elder's own actions (consent, sharing, pairing) use the real pages.
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const sql = postgres(E2E_DATABASE_URL, { max: 2, onnotice: () => {} });
const origin = { origin: BASE_URL };
const json = { "content-type": "application/json" };
const MARK = "B-private-marker-7391"; // text that must never reach another household

test.beforeEach(async () => {
  await resetDatabase(sql);
});
test.afterAll(async () => {
  await sql.end();
});

type HH = { id: string; elderId: string; medId: string; caregiver: Page; caregiverCtx: BrowserContext; elder: Page; elderCtx: BrowserContext };

async function makeHousehold(browser: Browser, base = BASE_URL): Promise<HH> {
  const caregiverCtx = await browser.newContext();
  const caregiver = await caregiverCtx.newPage();
  expect((await caregiver.request.post(`${base}/api/demo`, { headers: { origin: base } })).status()).toBe(201);
  const [h] = await sql`select id from households order by created_at desc limit 1`;
  const { code } = await (await caregiver.request.post(`${base}/api/invites`, { headers: { origin: base }, data: { role: "elder" } })).json();
  const elderCtx = await browser.newContext();
  const elder = await elderCtx.newPage();
  expect((await elder.request.post(`${base}/api/pair`, { headers: { origin: base }, data: { code } })).status()).toBe(200);
  const [e] = await sql`select id from users where household_id = ${h.id} and role = 'elder'`;
  const [m] = await sql`select id from medications where household_id = ${h.id} and name like 'Amlodipine%'`;
  return { id: h.id, elderId: e.id, medId: m.id, caregiver, caregiverCtx, elder, elderCtx };
}
const today = async () => (await sql`select (now() at time zone 'Asia/Kolkata')::date::text as d`)[0].d as string;

async function insertReport(h: HH, status: "taken" | "not_taken", supersede = false, excerpt = "") {
  const date = await today();
  await sql.begin(async (tx) => {
    const id = crypto.randomUUID();
    if (supersede) await tx`update medication_reports set superseded_by = ${id} where elder_id = ${h.elderId} and medication_id = ${h.medId} and local_date = ${date} and slot = 'morning' and superseded_by is null`;
    await tx`insert into medication_reports (id, household_id, elder_id, medication_id, slot, local_date, status, source, reported_at, excerpt) values (${id}, ${h.id}, ${h.elderId}, ${h.medId}, 'morning', ${date}, ${status}, 'elder_voice', now(), ${excerpt})`;
    await tx`insert into care_events (household_id, type, actor_user_id, payload) values (${h.id}, ${supersede ? "care.medication_changed" : "care.medication_reported"}, ${h.elderId}, ${tx.json({ medicationId: h.medId, slot: "morning", status })})`;
  });
}
async function insertWellness(h: HH, kind: string, label: string, words = "words") {
  const date = await today();
  await sql.begin(async (tx) => {
    await tx`insert into wellness_events (household_id, elder_id, kind, label, elder_words, local_date) values (${h.id}, ${h.elderId}, ${kind}, ${label}, ${words}, ${date})`;
    await tx`insert into care_events (household_id, type, actor_user_id, payload) values (${h.id}, 'care.wellness_noted', ${h.elderId}, ${tx.json({ kind })})`;
  });
}
async function shareAll(h: HH) {
  expect((await h.elder.request.post(`${BASE_URL}/api/consents`, { headers: origin, data: { granted: true } })).status()).toBe(200);
}

// ── 3. pairing and verification, including expired and reused invitations ───────────────────────────────────────────
test("pairing flow in the real pages: a code works once, expired and wrong codes are refused, a second caregiver can be added and removed", async ({ browser }) => {
  const caregiver = await (await browser.newContext()).newPage();
  await caregiver.goto("/");
  await caregiver.getByTestId("demo-sample").click();
  await expect(caregiver).toHaveURL(/\/caregiver$/);

  const pair = async (page: Page, code: string, name?: string) => {
    await page.goto("/pair");
    await page.getByLabel("Pairing code").fill(code);
    if (name) await page.getByLabel(/Your name/).fill(name);
    await page.getByRole("button", { name: "Pair this device" }).click();
  };
  const refused = async (page: Page) => {
    await expect(page.getByText("This code is not valid. It may be expired or already used.")).toBeVisible();
    await expect(page).not.toHaveURL(/\/(elder|caregiver)$/);
  };

  // A fresh code pairs the elder once...
  await caregiver.evaluate(() => (location.hash = "pair-heading")); // the Devices view
  await caregiver.getByRole("button", { name: /Pair Lakshmi/ }).click();
  const code1 = (await caregiver.getByTestId("invite-code-elder").textContent())!.trim();
  const elder = await (await browser.newContext()).newPage();
  await pair(elder, code1);
  await expect(elder).toHaveURL(/\/elder$/);
  // ...and cannot be used again, from any other browser.
  const reuse = await (await browser.newContext()).newPage();
  await pair(reuse, code1);
  await refused(reuse);

  // An expired code is refused with the same message.
  await caregiver.evaluate(() => (location.hash = "pair-heading")); // the Devices view
  await caregiver.getByRole("button", { name: /Pair Lakshmi/ }).click();
  await expect(caregiver.getByTestId("invite-code-elder")).not.toHaveText(code1);
  const code2 = (await caregiver.getByTestId("invite-code-elder").textContent())!.trim();
  await sql`update invites set expires_at = now() - interval '1 minute' where used_at is null`;
  const late = await (await browser.newContext()).newPage();
  await pair(late, code2);
  await refused(late);

  // A wrong code and a malformed code get the same answer, and reveal nothing.
  const wrong = await (await browser.newContext()).newPage();
  await pair(wrong, "AAAA-AAAA");
  await refused(wrong);

  // Add a second caregiver; they need a name, they see the same waiting state, and can be signed out remotely.
  await caregiver.getByRole("button", { name: "Invite another caregiver" }).click();
  const code3 = (await caregiver.getByTestId("invite-code-caregiver").textContent())!.trim();
  const second = await (await browser.newContext()).newPage();
  await pair(second, code3, "Meena (synthetic)");
  await expect(second).toHaveURL(/\/caregiver$/);
  await expect(second.getByText("Meena (synthetic)").first()).toBeVisible();
  await expect(second.getByTestId("consent-pending")).toBeVisible();
  await caregiver.reload();
  await caregiver.getByRole("listitem").filter({ hasText: "Meena (synthetic)" }).getByRole("button", { name: "Sign out" }).click();
  await expect.poll(async () => (await second.request.get(`${BASE_URL}/api/care/dashboard`)).status(), { timeout: 8000 }).toBe(401);
  // Failed attempts (reused, expired, wrong code) created no session: only the first caregiver, the elder and the second caregiver ever signed in.
  const sessions = await sql`select count(*)::int as n from device_sessions`;
  expect(sessions[0].n).toBe(3);
});

// ── 2. two independent households ───────────────────────────────────────────────────────────────────────────────────
test("two households: an authenticated caregiver cannot reach another household's data, by any route", async ({ browser }) => {
  const A = await makeHousehold(browser);
  const B = await makeHousehold(browser);
  await shareAll(A);
  await shareAll(B);
  await insertReport(B, "taken", false, MARK);
  await insertWellness(B, "symptom", MARK, `${MARK} words`);
  await insertReport(A, "taken", false, "A-excerpt");
  await insertWellness(A, "meal", "A-meal-label");
  const [turn] = await sql`insert into conversation_turns (household_id, elder_id, role, text, language) values (${B.id}, ${B.elderId}, 'assistant', ${MARK}, 'en-IN') returning id`;
  const [bSession] = await sql`select id from device_sessions where household_id = ${B.id} limit 1`;

  // Sanity: each caregiver sees their own household, so a leak would be visible.
  const own = await (await A.caregiver.request.get(`${BASE_URL}/api/care/dashboard`)).json();
  expect(JSON.stringify(own)).toContain("A-meal-label");
  const theirs = await (await B.caregiver.request.get(`${BASE_URL}/api/care/dashboard`)).json();
  expect(JSON.stringify(theirs)).toContain(MARK);

  // Caregiver A, every readable endpoint, with and without identifiers of household B supplied by the attacker.
  const injected = `householdId=${B.id}&elderId=${B.elderId}&household=${B.id}&user=${B.elderId}`;
  const paths = ["/api/care/dashboard", "/api/care/digest?days=14", "/api/care/summary", "/api/care/version", "/api/devices", `/api/care/dashboard?${injected}`, `/api/care/digest?${injected}`, `/api/care/dashboard?date=${await today()}&${injected}`];
  for (const p of paths) {
    const res = await A.caregiver.request.get(`${BASE_URL}${p}`);
    expect(res.status(), p).toBeLessThan(500);
    const body = await res.text();
    expect(body, `${p} leaked household B`).not.toContain(MARK);
    expect(body, `${p} leaked household B ids`).not.toContain(B.id);
    expect(body).not.toContain(B.elderId);
  }
  // Elder A cannot play household B's reply, and a caregiver cannot use the elder-only voice endpoints at all.
  expect((await A.elder.request.get(`${BASE_URL}/api/voice/tts?turn=${turn.id}`)).status()).toBe(404);
  expect((await A.caregiver.request.get(`${BASE_URL}/api/voice/tts?turn=${turn.id}`)).status()).toBe(403);
  // A caregiver cannot revoke another household's device, and that device keeps working.
  const revoke = await A.caregiver.request.post(`${BASE_URL}/api/devices/${bSession.id}/revoke`, { headers: origin });
  expect([403, 404]).toContain(revoke.status());
  expect((await B.caregiver.request.get(`${BASE_URL}/api/care/dashboard`)).status()).toBe(200);
  // Invitations made by A only ever join A's household.
  const { code } = await (await A.caregiver.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "caregiver" } })).json();
  const joiner = await (await browser.newContext()).newPage();
  await joiner.request.post(`${BASE_URL}/api/pair`, { headers: origin, data: { code, displayName: "Joiner (synthetic)" } });
  const joined = await joiner.request.get(`${BASE_URL}/api/care/dashboard`);
  expect(JSON.stringify(await joined.json())).not.toContain(MARK);
  const [member] = await sql`select household_id from users where display_name = 'Joiner (synthetic)'`;
  expect(member.household_id).toBe(A.id);
  // The browser pages too: nothing of B's is on A's screen.
  await A.caregiver.goto("/caregiver");
  await expect(A.caregiver.getByTestId("wellness-list")).toContainText("A-meal-label");
  await expect(A.caregiver.locator("body")).not.toContainText(MARK);
  // Sharing choices are per household: A hiding wellness does not change B.
  await A.elder.request.post(`${BASE_URL}/api/sharing`, { headers: origin, data: { category: "wellness", shared: false } });
  expect(JSON.stringify(await (await B.caregiver.request.get(`${BASE_URL}/api/care/dashboard`)).json())).toContain(MARK);
});

// ── 4. withdrawal across active sessions, and direct API requests for hidden information ────────────────────────────
test("consent withdrawal and hidden kinds: every active caregiver session loses access at once, and direct API calls return nothing", async ({ browser }) => {
  const H = await makeHousehold(browser);
  await shareAll(H);
  await insertReport(H, "taken", false, "excerpt-words-must-not-leak");
  await insertWellness(H, "symptom", "headache-label", "elder said private words");

  // A second caregiver device in the same household, also watching.
  const { code } = await (await H.caregiver.request.post(`${BASE_URL}/api/invites`, { headers: origin, data: { role: "caregiver" } })).json();
  const secondCtx = await browser.newContext();
  const second = await secondCtx.newPage();
  await second.goto("/pair");
  await second.getByLabel("Pairing code").fill(code);
  await second.getByLabel(/Your name/).fill("Meena (synthetic)");
  await second.getByRole("button", { name: "Pair this device" }).click();
  await expect(second).toHaveURL(/\/caregiver$/);
  for (const page of [H.caregiver, second]) {
    await page.goto("/caregiver");
    await expect(page.getByTestId("wellness-list")).toContainText("headache-label");
  }

  // Hide one kind: both sessions are told it is not shared; direct requests carry nothing of it.
  await H.elder.request.post(`${BASE_URL}/api/sharing`, { headers: origin, data: { category: "wellness", shared: false } });
  for (const page of [H.caregiver, second]) await expect(page.getByTestId("wellness-hidden")).toBeVisible({ timeout: 5000 });
  for (const ctx of [H.caregiverCtx, secondCtx]) {
    const dash = await ctx.request.get(`${BASE_URL}/api/care/dashboard`);
    expect(dash.headers()["cache-control"]).toContain("no-store");
    const body = await dash.json();
    expect(body.wellness).toBeNull();
    const text = JSON.stringify(body);
    expect(text).not.toContain("headache-label");
    expect(text).not.toContain("elder said private words");
    const digest = await (await ctx.request.get(`${BASE_URL}/api/care/digest?days=14`)).text();
    expect(digest).not.toContain("headache-label");
  }

  // Withdraw consent: both pages react together, and nothing at all can be fetched afterwards.
  await H.elder.goto("/elder/sharing");
  const button = H.elder.getByRole("button", { name: "Stop sharing with my family" });
  await expect(button).toBeVisible();
  // Start the clocks first, then tap: each caregiver page is timed from the moment of the elder's tap.
  const t0 = Date.now();
  const waits = [H.caregiver, second].map((p) => p.waitForFunction('!!document.querySelector("[data-testid=consent-pending]")', undefined, { polling: 50, timeout: 8000 }).then(() => Date.now() - t0));
  await button.click();
  const times = await Promise.all(waits);
  console.log(`withdrawal: both sessions hid everything ${times.map((t) => `${t} ms`).join(" and ")} after the elder's tap`);
  expect(Math.max(...times)).toBeLessThan(3000);
  for (const page of [H.caregiver, second]) {
    await expect(page.getByTestId("medication-list")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText("headache-label");
  }
  for (const ctx of [H.caregiverCtx, secondCtx]) {
    for (const p of ["/api/care/dashboard", "/api/care/dashboard?date=" + (await today()), "/api/care/digest?days=14", "/api/care/summary"]) {
      const res = await ctx.request.get(`${BASE_URL}${p}`);
      expect(res.status(), p).toBe(403);
      const text = await res.text();
      expect(text).toContain("consent_required");
      for (const secret of ["headache-label", "excerpt-words-must-not-leak", "elder said private words", "BP tablet\",\"slots"]) expect(text).not.toContain(secret);
    }
    const v = await (await ctx.request.get(`${BASE_URL}/api/care/version`)).json();
    expect(Object.keys(v).sort()).toEqual(["serverTime", "version"]); // a number and a clock, nothing else
    expect((await ctx.request.post(`${BASE_URL}/api/care/seen`, { headers: origin })).status()).toBe(403);
  }
  // Records still exist for the elder (withdrawal stops sharing, it does not delete), and sharing again restores them.
  expect((await sql`select count(*)::int as n from medication_reports where household_id = ${H.id}`)[0].n).toBe(1);
  await H.elder.reload();
  await H.elder.goto("/elder/sharing");
  await H.elder.getByRole("button", { name: "Yes, share with my family" }).click();
  await expect(H.caregiver.getByTestId("slot-BP tablet-morning")).toHaveAttribute("data-state", "reported_taken", { timeout: 5000 });
});

// ── 7. provider failures must not create records ────────────────────────────────────────────────────────────────────
test("provider failures (a rejected key on the voice server): no medicine report, proposal, wellness note or turn is stored", async ({ browser }) => {
  const H = await makeHousehold(browser, VOICE_UI_BASE_URL); // this server holds placeholder keys, so every provider call is refused for real
  const post = (text: string, key: string) => H.elder.request.post(`${VOICE_UI_BASE_URL}/api/voice/turn`, { headers: { origin: VOICE_UI_BASE_URL, "idempotency-key": key }, data: { text } });
  for (const [i, text] of ["I took my BP tablet this morning", "I had two idlis and my knee hurts", "yes", "అవును", "I slept badly last night", "BP tablet vesukunna"].entries()) {
    const res = await post(text, `fail-key-${i}-aaaa`);
    expect([502, 503, 504], `"${text}" -> ${res.status()}`).toContain(res.status());
    const body = await res.json();
    expect(body.error?.message).toBeTruthy();
    expect(JSON.stringify(body)).not.toMatch(/placeholder-not-a-real-key/); // the key never reaches the client
  }
  for (const table of ["medication_reports", "pending_care_actions", "wellness_events", "conversation_turns"]) {
    const rows = await sql.unsafe(`select count(*)::int as n from ${table} where household_id = '${H.id}'`);
    expect(rows[0].n, table).toBe(0);
  }
  // The feed gained no care events either, so a caregiver's page has nothing new to show.
  const events = await sql`select count(*)::int as n from care_events where household_id = ${H.id} and type like 'care.%'`;
  expect(events[0].n).toBe(0);
  // An emergency still gets its fixed guidance on the same broken server.
  const urgent = await post("I have chest pain", "fail-key-urgent-1");
  expect(urgent.status()).toBe(200);
  expect((await urgent.json()).guidance).toBe("fixed");
});

// ── 5. at least ten foreground updates, timed ───────────────────────────────────────────────────────────────────────
test("synchronization: 12 foreground updates, each timed from database commit to the caregiver's screen", async ({ browser }) => {
  const H = await makeHousehold(browser);
  await shareAll(H);
  await H.caregiver.goto("/caregiver");
  await expect(H.caregiver.getByTestId("sync-status")).toContainText("Live");
  const samples: { n: number; kind: string; ms: number }[] = [];
  let first = true;
  let last: "taken" | "not_taken" = "not_taken";
  for (let n = 1; n <= 12; n++) {
    // A varying pause, so updates land at different moments of the page's 2-second cycle.
    await H.caregiver.waitForTimeout(150 + ((n * 371) % 1900));
    let kind: string;
    let ms: number;
    if (n % 3 === 0) {
      last = last === "taken" ? "not_taken" : "taken";
      const expected = last === "taken" ? "reported_taken" : "reported_not_taken";
      kind = first ? "medicine report" : "correction";
      await insertReport(H, last, !first);
      first = false;
      const t0 = Date.now();
      await H.caregiver.waitForFunction(`document.querySelector('[data-testid="slot-BP tablet-morning"]')?.getAttribute("data-state") === "${expected}"`, undefined, { polling: 50, timeout: 8000 });
      ms = Date.now() - t0;
    } else {
      kind = "wellness note";
      const label = `update-${n}`;
      await insertWellness(H, "meal", label);
      const t0 = Date.now();
      await H.caregiver.waitForFunction(`document.querySelector('[data-testid="wellness-list"]')?.textContent?.includes("${label}")`, undefined, { polling: 50, timeout: 8000 });
      ms = Date.now() - t0;
    }
    samples.push({ n, kind, ms });
  }
  const sorted = samples.map((s) => s.ms).sort((a, b) => a - b);
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : Math.round((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2);
  const stats = { updates: samples.length, minMs: sorted[0], medianMs: median, maxMs: sorted.at(-1), allUnder3000ms: sorted.every((x) => x < 3000), pollIntervalMs: 2000 };
  console.log(`sync x${samples.length}: min ${stats.minMs} ms, median ${stats.medianMs} ms, max ${stats.maxMs} ms, all under 3000 ms: ${stats.allUnder3000ms}`);
  mkdirSync("docs/phase-reports", { recursive: true });
  writeFileSync("docs/phase-reports/phase-4-sync-measurements.json", JSON.stringify({ measuredAt: new Date().toISOString(), method: "Playwright, two browser contexts, production build, foreground tab; clock starts when the PostgreSQL transaction commits and stops when the caregiver's DOM shows the change (polled every 50 ms)", ...stats, samples }, null, 2));
  expect(stats.allUnder3000ms, JSON.stringify(samples)).toBe(true);
});
