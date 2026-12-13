// Seeds a synthetic household into the preview's own database through the app's API, plus a few DB rows (a medicine report, wellness notes)
// that a live voice turn would normally write. Synthetic data only; no provider is called, nothing is spent.
// seed(base, {browser, lang, consent, records, alert}) -> { cg, el, cp, ep } (two paired contexts and their pages).
import { readFileSync } from "node:fs";
import postgres from "postgres";

const dbUrl = () => /^DATABASE_URL=(.+)$/m.exec(readFileSync(new URL("../.env", import.meta.url), "utf8"))?.[1]?.trim().replace(/^["']|["']$/g, "");

export async function seed(base, { save = null, browser, lang = "en-IN", consent = true, records = true, onboarded = true, alert = false, cgVp = { width: 1440, height: 900 }, elVp = { width: 390, height: 844 }, scheme = "light" }) {
  const o = { origin: base, "content-type": "application/json" };
  const cg = await browser.newContext({ viewport: cgVp, baseURL: base, colorScheme: scheme });
  const el = await browser.newContext({ viewport: elVp, baseURL: base, deviceScaleFactor: 2, isMobile: true, colorScheme: scheme });
  const kind = onboarded ? "sample" : "fresh";
  if ((await cg.request.post("/api/demo", { headers: o, data: { kind } })).status() !== 201) throw new Error("demo create failed");
  const inv = async (role) => (await (await cg.request.post("/api/invites", { headers: o, data: { role } })).json()).code;
  const [cc, ec] = [await inv("caregiver"), await inv("elder")];
  await el.request.post("/api/pair", { headers: o, data: { code: ec } });
  if (onboarded) {
    await el.request.post("/api/elder/setup", { headers: o, data: { language: lang } });
    await el.request.post("/api/elder/setup", { headers: o, data: { onboarded: true } });
    if (consent) await el.request.post("/api/consents", { headers: o, data: { granted: true } });
  }
  await cg.request.post("/api/pair", { headers: o, data: { code: cc } });
  if (onboarded && records) {
    const sql = postgres(dbUrl(), { max: 1 });
    try {
      const [{ id: elder, household_id: hh }] = await sql`select id, household_id from users where role='elder' and display_name like 'Lakshmi%' order by created_at desc limit 1`;
      const meds = await sql`select m.id, m.name, s.slot from medications m join medication_slots s on s.medication_id=m.id where m.elder_id=${elder}`;
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
      const first = meds.find((m) => m.name.startsWith("Amlodipine"));
      if (first) await sql`insert into medication_reports (household_id, elder_id, medication_id, slot, local_date, status, source) values (${hh}, ${elder}, ${first.id}, ${first.slot}, ${today}, 'taken', 'elder_voice')`;
      for (const [kind2, label, words] of [["meal", "Idli and chutney for breakfast", "I had idli this morning"], ["activity", "Morning walk in the garden", "I went for my walk"], ["mood", "Feeling cheerful", "I feel happy today"]])
        await sql`insert into wellness_events (household_id, elder_id, kind, label, elder_words, local_date) values (${hh}, ${elder}, ${kind2}, ${label}, ${words}, ${today})`;
      await sql`insert into care_events (household_id, type) values (${hh}, 'seed.records')`;
    } finally { await sql.end(); }
  }
  if (save) { await cg.storageState({ path: `${save}-cg.json` }); await el.storageState({ path: `${save}-el.json` }); }
  if (alert) await el.request.post("/api/alerts", { headers: o, data: { reason: "sos" } }).catch(() => null);
  return { cg, el };
}
