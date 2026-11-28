import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const MORNING = new Date("2026-11-28T02:45:00Z"); // 08:15 in India

async function elderSession() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
}
const chat = (text: string) => JSON.stringify({ mode: "continue", emotion: "warm", text });
/** The conversation model says nothing about care; the narrow follow-up answers with each queued JSON in turn. */
function providersWith(...followUps: object[]): VoiceProviders {
  let n = 0;
  let i = 0;
  return {
    stt: { transcribe: async () => ({ text: "x", languageCode: "te-IN", languageProbability: 1 }) },
    chat: { reply: async (input) => (input.system.includes("REPORTED taking") ? JSON.stringify(followUps[Math.min(i++, followUps.length - 1)]) : chat(`అవునా ${++n}`)) },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
}
const talk = (elder: Awaited<ReturnType<typeof elderSession>>, providers: VoiceProviders, text: string, key: string) => runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: key, now: MORNING });
const said = (r: Awaited<ReturnType<typeof talk>>) => (r.status === "ok" ? r.reply : "");
const reports = () => getDb().select().from(schema.medicationReports);

describe("a tablet reported in everyday words", () => {
  it.each([
    ["Telugu", "ఈరోజు మాత్ర వేసుకున్నా అమ్మా", /ఏ మాత్ర వేసుకున్నారు అండి/],
    ["Telugu బిళ్ళ", "బిళ్ళ వేసుకున్నాను", /ఏ మాత్ర వేసుకున్నారు అండి/],
    ["Hindi", "आज गोली खा ली", /कौन सी दवा/],
    ["Tenglish", "ippudu matra vesukunna", /ఏ మాత్ర|Which one/],
  ])("%s: asks ONE warm question naming their medicines, and records nothing", async (_n, text, expected) => {
    const elder = await elderSession();
    const out = await talk(elder, providersWith({ action: "report_medication", status: "taken", day: "today" }), text, "v-1");
    expect(said(out)).toMatch(expected);
    expect(said(out).split("?").length - 1).toBeLessThanOrEqual(2); // one question: "which did you take?" and the list of choices
    expect(out).toMatchObject({ care: { kind: "clarify", detail: { reason: "which_medicine" } } });
    expect(await reports()).toHaveLength(0);
  });

  it("uses the form of address they chose in the question", async () => {
    const elder = await elderSession();
    const { setPersona } = await import("@/server/voice/persona");
    await setPersona(elder.userId, { address: "amma" });
    const out = await talk(elder, providersWith({ action: "report_medication", status: "taken" }), "ఈరోజు మాత్ర వేసుకున్నా అమ్మా", "v-2");
    expect(said(out)).toContain("సరేనండి అమ్మా! ఏ మాత్ర వేసుకున్నారు అండి?");
  });

  it("answering which tablet leads to the usual confirmation, and only a yes writes the record with its identity, time and self-reported source", async () => {
    const elder = await elderSession();
    const providers = providersWith({ action: "report_medication", status: "taken", day: "today" }, { action: "report_medication", medication: "BP tablet", status: "taken", day: "today", slot: "morning" });
    await talk(elder, providers, "ఈరోజు మాత్ర వేసుకున్నా అమ్మా", "v-3a");
    const second = await talk(elder, providers, "BP టాబ్లెట్ వేసుకున్నా", "v-3b");
    expect(second).toMatchObject({ care: { kind: "confirmation_needed" } });
    expect(await reports()).toHaveLength(0);
    expect(said(await talk(elder, providers, "అవును", "v-3c"))).toContain("గుర్తు పెట్టుకున్నాను");
    const [row] = await reports();
    expect(row).toMatchObject({ status: "taken", slot: "morning", localDate: "2026-11-28", source: "elder_voice" });
    expect(row.reportedAt.getTime()).toBe(MORNING.getTime());
    const [med] = await getDb().select().from(schema.medications).where(and(eq(schema.medications.id, row.medicationId)));
    expect(med.aliases).toContain("BP tablet"); // the confirmed identity is the BP medicine, not a guess
  });

  it("with no note on record, says so kindly, helps them recall, and never tells them to take another dose", async () => {
    const elder = await elderSession();
    const out = await talk(elder, providersWith(), "did I take my BP tablet?", "v-4");
    const text = said(out);
    expect(text).toContain("You haven't told me anything about your BP tablet this morning");
    expect(text).toMatch(/Try to recall/);
    expect(text).toMatch(/ask a family member or your doctor/);
    expect(text).not.toMatch(/take (another|one more)|take it again|another dose|extra|should take/i);
    expect(await reports()).toHaveLength(0);
  });

  it("the Telugu no-history answer asks them to recall and never recommends a dose", async () => {
    const elder = await elderSession();
    const text = said(await talk(elder, providersWith(), "నేను ఈ రోజు BP మాత్ర వేసుకున్నానా?", "v-5"));
    expect(text).toContain("గుర్తు చేసుకోండి");
    expect(text).not.toMatch(/మళ్ళీ వేసుకోండి|ఇంకొకటి వేసుకోండి/);
  });
});
