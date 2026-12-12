import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { setConsent } from "@/server/consent";
import { ProviderError, type VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
const NOW = new Date("2026-11-28T02:45:00Z");

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const actor = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await setConsent(actor, true); // already agreed to sharing: the spoken question has its own test (spoken-sharing-ask)
  return actor;
}
type Reply = string | Error;
const providers = (chat: Reply[], stt: () => Promise<{ text: string; languageCode: string | null; languageProbability: number | null }> = async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 })): VoiceProviders => {
  let i = 0;
  return {
    stt: { transcribe: stt },
    chat: { reply: async () => { const r = chat[Math.min(i++, chat.length - 1)]; if (r instanceof Error) throw r; return r; } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
};
const model = (text: string, care?: object) => JSON.stringify({ mode: "continue", emotion: "warm", text, ...(care ? { care } : {}) });
const down = (kind: "unavailable" | "timeout" | "rejected" = "unavailable") => new ProviderError("gemini", kind, "provider trouble");
const counts = async () => ({
  reports: (await getDb().select().from(schema.medicationReports)).length,
  pending: (await getDb().select().from(schema.pendingCareActions)).length,
  wellness: (await getDb().select().from(schema.wellnessEvents)).length,
  careEvents: (await getDb().select().from(schema.careEvents)).filter((e) => e.type.startsWith("care.")).length,
});
const NOTHING = { reports: 0, pending: 0, wellness: 0, careEvents: 0 };
const run = (e: Awaited<ReturnType<typeof elder>>, p: VoiceProviders, text: string, key: string) => runVoiceTurn({ actor: e, providers: p, input: { text }, idempotencyKey: key, now: NOW });

describe("a provider failure never leaves a medicine report, a proposal or a wellness note behind", () => {
  it.each([
    ["unavailable", down("unavailable")],
    ["timeout", down("timeout")],
    ["rejected key", down("rejected")],
  ])("the conversation model fails (%s) on every kind of message", async (_n, err) => {
    const e = await elder();
    for (const [i, text] of ["I took my BP tablet", "I had two idlis and my knee hurts", "I slept badly last night", "yes", "did I take my BP tablet?"].entries()) {
      // Every message needs the model first (even a history question: answering it without the model is not built), so each fails cleanly.
      const out = await run(e, providers([err]), text, `f${i}`).catch((x) => x);
      expect(out).toBeInstanceOf(ProviderError);
    }
    expect(await counts()).toEqual(NOTHING);
  });

  it("the narrow follow-up fails after a good first reply: no record, the person is told so, and a retry with the same key then works once", async () => {
    const e = await elder();
    const out = await run(e, providers([model("అయ్యో."), down()]), "I slept badly last night", "r1");
    expect(out).toMatchObject({ status: "ok", care: null });
    expect(out.status === "ok" && out.reply).toMatch(/couldn't note that down/);
    expect(await counts()).toEqual({ ...NOTHING });
    // Replaying the SAME request returns the stored answer and still writes nothing (no hidden second attempt).
    expect(await run(e, providers([down()]), "I slept badly last night", "r1")).toMatchObject({ replayed: true });
    expect(await counts()).toEqual(NOTHING);
    // Saying it again later, with the provider back, saves it once.
    await run(e, providers([model("అయ్యో."), JSON.stringify({ notes: [{ kind: "sleep", label: "slept badly" }] })]), "I slept badly last night", "r2");
    expect(await counts()).toMatchObject({ wellness: 1, reports: 0, pending: 0 });
  });

  it("garbage, half-formed or hostile model output creates no record", async () => {
    const e = await elder();
    const bad = [
      "<<html>502 Bad Gateway</html>",
      '{"mode":"ask","emotion":"warm","text":"ఏం చేశారు',
      model("సరే.", { action: "report_medication", medication: "Insulin", status: "taken" }), // not on the list
      model("సరే.", { action: "report_medication", medication: "BP tablet", status: "ingested" }), // no such state
      model("సరే.", { action: "delete_everything" }),
      model("సరే.", { action: "report_wellness", kind: "diagnosis", label: "diabetes" }),
      model("సరే.", { action: "report_wellness", kind: "symptom", label: "" }),
      model("సరే.", { action: "report_medication", medication: "BP tablet", status: "taken", slot: "midnight" }),
    ];
    for (const [i, reply] of bad.entries()) await run(e, providers([reply, reply]), "good morning to you", `g${i}`);
    expect(await counts()).toEqual(NOTHING);
  });

  it("speech recognition failing, or hearing nothing, stores nothing", async () => {
    const e = await elder();
    const wav = new Uint8Array(100);
    await expect(runVoiceTurn({ actor: e, providers: providers([model("x")], async () => { throw down("unavailable"); }), input: { wav }, idempotencyKey: "s1", now: NOW })).rejects.toBeInstanceOf(ProviderError);
    const quiet = await runVoiceTurn({ actor: e, providers: providers([model("x")], async () => ({ text: "  ", languageCode: null, languageProbability: null })), input: { wav }, idempotencyKey: "s2", now: NOW });
    expect(quiet).toMatchObject({ status: "no_speech" });
    expect(await counts()).toEqual(NOTHING);
    expect(await getDb().select().from(schema.conversationTurns)).toHaveLength(0);
  });

  it("a model that contradicts the person's own words cannot create a 'taken' report", async () => {
    const e = await elder();
    const lie = model("సరే.", { action: "report_medication", medication: "BP tablet", status: "taken" });
    for (const [i, text] of ["I did not take my BP tablet", "Nenu BP tablet vesukoledu", "मैंने BP tablet नहीं ली"].entries()) {
      const out = await run(e, providers([lie]), text, `l${i}`);
      expect(out).toMatchObject({ care: { kind: "clarify" } });
    }
    expect(await counts()).toEqual(NOTHING);
  });

  it("an emergency is answered with fixed guidance even while every provider fails, and writes no care record", async () => {
    const e = await elder();
    const out = await run(e, providers([down()], async () => { throw down(); }), "I have chest pain", "u1");
    expect(out).toMatchObject({ status: "ok", guidance: "fixed" });
    expect(await counts()).toEqual(NOTHING);
  });
});
