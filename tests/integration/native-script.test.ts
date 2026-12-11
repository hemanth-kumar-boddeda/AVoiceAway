import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { mentionsMedicineWord } from "@/server/care/intent";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
const MORNING = new Date("2026-11-28T02:45:00Z");

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
}
const model = (text: string, care?: object) => JSON.stringify({ mode: "continue", emotion: "warm", text, ...(care ? { care } : {}) });
const providers = (replies: string[], speech: { text: string; languageCode: string }): VoiceProviders => {
  let i = 0;
  return {
    stt: { transcribe: async () => ({ ...speech, languageProbability: 1 }) },
    chat: { reply: async () => replies[Math.min(i++, replies.length - 1)] },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
};
const report = JSON.stringify({ action: "report_medication", medication: "BP tablet", status: "taken" }); // what the narrow follow-up returns
const spoken = (e: Awaited<ReturnType<typeof elder>>, p: VoiceProviders, key: string) => runVoiceTurn({ actor: e, providers: p, input: { wav: new Uint8Array(100) }, idempotencyKey: key, now: MORNING });

describe("speech recognition writes medicine names in native script", () => {
  it("a medicine written in Telugu script, with the model forgetting the care part, still reaches a confirmation question", async () => {
    const e = await elder();
    const p = providers([model("చాలా మంచిది."), report], { text: "నేను ఈరోజు ఉదయం బీపీ టాబ్లెట్ వేసుకున్నాను.", languageCode: "te-IN" });
    const out = await spoken(e, p, "ns1");
    expect(out).toMatchObject({ status: "ok", care: { kind: "confirmation_needed" } });
    expect(out.status === "ok" && out.reply).toBe("ఈ ఉదయం BP tablet వేసుకున్నారని రాసుకోమంటారా?");
    expect(await getDb().select().from(schema.medicationReports)).toHaveLength(0);
  });

  it("a name that matches no alias still reaches the narrow follow-up because the words say 'tablet', and with several medicines it ASKS which one instead of accepting the model's guess", async () => {
    // Finale safety batch: "రక్తపోటు" (blood pressure) is not on the list, so only the model inferred "BP tablet". With two medicines
    // on the list, AVoiceAway asks which one; nothing is proposed or written on the model's guess.
    const e = await elder();
    const p = providers([model("అలాగే."), JSON.stringify({ action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" })], { text: "నేను ఉదయం రక్తపోటు టాబ్లెట్ వేసుకున్నాను.", languageCode: "te-IN" });
    const out = await spoken(e, p, "ns2");
    expect(out).toMatchObject({ care: { kind: "clarify", detail: { reason: "which_medicine" } } });
    expect(await getDb().select().from(schema.pendingCareActions)).toHaveLength(0);
    expect(await getDb().select().from(schema.medicationReports)).toHaveLength(0);
  });

  it("Hindi script works the same", async () => {
    const e = await elder();
    const p = providers([model("ठीक है।"), report], { text: "मैंने आज सुबह बीपी टैबलेट ले ली।", languageCode: "hi-IN" });
    const out = await spoken(e, p, "ns3");
    expect(out.status === "ok" && out.reply).toBe("आज सुबह की BP tablet ले ली, ऐसा लिख लूँ?");
  });

  it("the word check", () => {
    for (const t of ["బీపీ టాబ్లెట్", "दवा ली", "tablet", "మందు", "goli"]) expect(mentionsMedicineWord(t)).toBe(true);
    for (const t of ["good morning", "నమస్తే", "टहलने गई"]) expect(mentionsMedicineWord(t)).toBe(false);
  });
});
