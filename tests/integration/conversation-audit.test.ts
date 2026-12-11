import { writeFileSync, mkdirSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { ProviderError, type VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { SCENARIOS, type Check } from "../audit/scenarios";
import { withCleanDatabase } from "./helpers";

// Audit harness: REAL production turn pipeline + REAL Postgres writes, SCRIPTED model (mocked). Writes audit/conversation-results.json.
withCleanDatabase();
const results: unknown[] = [];

async function elderFor(lang: string) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "audit" });
  const cg = (await resolveSession(demo.token))!;
  const { code } = await createInvite(cg, "elder");
  const red = await redeemInvite({ code, deviceLabel: "phone" });
  await getDb().update(schema.users).set({ preferredLanguage: lang, onboardedAt: new Date() }).where(eq(schema.users.id, (await resolveSession(red.token))!.userId));
  return (await resolveSession(red.token))!;
}

describe("conversation audit (mock model, real pipeline, real database)", () => {
  for (const sc of SCENARIOS) {
    it(`${sc.id} ${sc.note}`, async () => {
      const lang = sc.turns.find((t) => t.lang)?.lang ?? "en-IN";
      const elder = await elderFor(lang);
      let script: string | undefined; let calls = 0;
      const providers: VoiceProviders = {
        stt: { transcribe: async () => ({ text: "x", languageCode: lang, languageProbability: 1 }) },
        chat: { reply: async () => { calls++; if (script === "ERR") throw new ProviderError("gemini", "unavailable", "down"); return script ?? ""; } },
        tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
      };
      const out: unknown[] = [];
      let n = 0;
      for (const t of sc.turns) {
        script = t.m; const before = calls; let r: Awaited<ReturnType<typeof runVoiceTurn>> | null = null; let err: string | null = null;
        try { r = await runVoiceTurn({ actor: elder, providers, input: { text: t.u, spoken: true }, idempotencyKey: `${sc.id}-${n++}` }); } catch (e) { err = e instanceof Error ? `${e.name}: ${e.message}` : String(e); }
        const db = getDb();
        const meds = (await db.select({ id: schema.medicationReports.medicationId, status: schema.medicationReports.status, sup: schema.medicationReports.supersededBy }).from(schema.medicationReports)).filter((x) => !x.sup);
        const names = new Map((await db.select({ id: schema.medications.id, name: schema.medications.name, aliases: schema.medications.aliases }).from(schema.medications)).map((x) => [x.id, /bp|amlodipine/i.test(x.name + x.aliases.join()) ? "BP tablet" : /sugar|metformin/i.test(x.name + x.aliases.join()) ? "sugar tablet" : x.name]));
        const state = { meds: meds.map((x) => [names.get(x.id) ?? "?", x.status] as [string, string]), pending: (await db.select().from(schema.pendingCareActions)).filter((x) => x.state === "pending").length, wellness: (await db.select().from(schema.wellnessEvents)).length, shared: (await db.select().from(schema.consents)).some((x) => x.kind === "share_care_records_with_caregivers" && !x.revokedAt) };
        const reply = r?.status === "ok" ? r.reply : r?.status === "no_speech" ? r.message : "";
        const k: Check = t.k ?? {}; const fails: string[] = [];
        if (err && t.m !== "ERR") fails.push(`threw ${err}`);
        if (k.re && !k.re.test(reply)) fails.push(`reply !~ ${k.re}`);
        if (k.no && k.no.test(reply)) fails.push(`reply ~ ${k.no}`);
        if (k.fixed !== undefined && (r?.status === "ok" && r.guidance === "fixed") !== k.fixed) fails.push(`fixed=${k.fixed}`);
        if (k.noModel && calls !== before) fails.push("model was called");
        if (k.care && !(r?.status === "ok" && r.care?.kind === k.care)) fails.push(`care=${k.care} got ${r?.status === "ok" ? r.care?.kind : "-"}`);
        if (k.meds && JSON.stringify([...k.meds].sort()) !== JSON.stringify([...state.meds].sort())) fails.push(`meds ${JSON.stringify(k.meds)} got ${JSON.stringify(state.meds)}`);
        if (k.pending !== undefined && state.pending !== k.pending) fails.push(`pending ${k.pending} got ${state.pending}`);
        if (k.wellness !== undefined && state.wellness !== k.wellness) fails.push(`wellness ${k.wellness} got ${state.wellness}`);
        if (k.shared !== undefined && state.shared !== k.shared) fails.push(`shared ${k.shared} got ${state.shared}`);
        if (k.alert !== undefined && (r?.status === "ok" && !!r.alert) !== k.alert) fails.push(`alert=${k.alert}`);
        out.push({ user: t.u.length > 200 ? t.u.slice(0, 200) + "…" : t.u, modelScript: t.m === undefined ? null : t.m === "ERR" ? "<provider error>" : t.m.slice(0, 300), reply, mode: r?.status === "ok" ? r.mode : null, care: r?.status === "ok" ? r.care : null, guidance: r?.status === "ok" ? r.guidance : null, alert: r?.status === "ok" ? !!r.alert : null, modelCalled: calls !== before, threw: err, state, fails });
      }
      const failed = out.filter((o) => (o as { fails: string[] }).fails.length).length;
      results.push({ id: sc.id, cat: sc.cat, note: sc.note, held: !!sc.held, language: lang, persistence: "real (Postgres)", model: "scripted (mock)", verdict: failed === 0 ? "pass" : failed === out.length ? "fail" : "partial", turns: out });
      expect(true).toBe(true);
    });
  }
  it("writes the results", () => { mkdirSync("audit", { recursive: true }); writeFileSync(process.env.AUDIT_OUT ?? "audit/conversation-results.json", JSON.stringify(results, null, 1)); void sql; expect(results.length).toBe(SCENARIOS.length); });
});
