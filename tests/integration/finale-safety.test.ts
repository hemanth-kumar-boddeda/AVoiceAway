import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Finale safety batch (6 Dec 2026), at the level of a whole voice turn with typed text and stub providers: no network, no provider,
// no phone. The synthetic household has two medicines: "BP tablet" and "sugar tablet". All sentences are fictional.
const T0 = new Date("2026-11-28T02:45:00Z"); // 08:15 in India
const at = (s: number) => new Date(T0.getTime() + s * 1000);

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const cg = (await resolveSession(demo.token))!;
  const { code } = await createInvite(cg, "elder");
  const e = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await setConsent(e, true);
  return e;
}
/** The model always "guesses" the BP tablet; the point is whether AVoiceAway accepts that guess. */
const guessing = (care: Record<string, unknown> | null = { action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" }): VoiceProviders => ({
  stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
  chat: { reply: async () => JSON.stringify({ mode: "continue", emotion: "warm", text: "OK.", ...(care ? { care } : {}) }) },
  tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
});
type E = Awaited<ReturnType<typeof elder>>;
const say = (e: E, text: string, key: string, t = 0, p = guessing()) => runVoiceTurn({ actor: e, providers: p, input: { text }, idempotencyKey: key, now: at(t) });
const alerts = () => getDb().select().from(schema.alerts);
const reports = () => getDb().select().from(schema.medicationReports);
const pending = () => getDb().select().from(schema.pendingCareActions);

describe("4. several medicines and none named: ask which, never accept the model's guess", () => {
  it.each([
    ["English", "I took that tablet"],
    ["English", "I took my medicine"],
    ["Telugu", "ఆ టాబ్లెట్ వేసుకున్నాను"],
    ["Hindi", "मैंने अपनी गोली ले ली"],
    ["Tenglish", "Aa tablet vesukunna"],
    ["Hinglish", "Maine woh goli le li"],
  ])("%s: %s", async (_, text) => {
    const e = await elder();
    const out = await say(e, text, `w-${text}`);
    expect(out).toMatchObject({ care: { kind: "clarify", detail: { reason: "which_medicine" } } });
    expect(await pending()).toHaveLength(0);
    expect(await reports()).toHaveLength(0);
  });

  it.each([
    ["English", "I took my BP tablet"],
    ["Telugu, mixed script", "నేను ఉదయం BP టాబ్లెట్ వేసుకున్నా"],
    ["Telugu script", "నేను బీపీ టాబ్లెట్ వేసుకున్నాను"],
    ["Hindi script", "मैंने बीपी की गोली ले ली"],
    ["Tenglish", "Nenu BP tablet vesukunna"],
    ["Hinglish", "Maine BP ki goli le li"],
  ])("a named medicine goes on to the spoken confirmation, still nothing written before yes (%s)", async (_, text) => {
    const e = await elder();
    const out = await say(e, text, `n-${text}`);
    expect(out).toMatchObject({ care: { kind: "confirmation_needed" } });
    expect(await reports()).toHaveLength(0);
  });

  it("the model's guess is refused even when it CONTRADICTS nothing: naming the medicine in the answer then works", async () => {
    const e = await elder();
    expect(await say(e, "I took that tablet", "a1")).toMatchObject({ care: { kind: "clarify", detail: { reason: "which_medicine" } } });
    expect(await say(e, "the BP tablet", "a2", 10)).toMatchObject({ care: { kind: "confirmation_needed" } });
    expect(await say(e, "yes", "a3", 20)).toMatchObject({ care: { kind: "recorded" } });
    expect(await reports()).toHaveLength(1);
  });

  it("a model guess that contradicts the named medicine is still a question (unchanged)", async () => {
    const e = await elder();
    const out = await say(e, "I took my sugar tablet", "c1", 0, guessing({ action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" }));
    expect(out).toMatchObject({ care: { kind: "clarify", detail: { reason: "which_medicine" } } });
  });
});

describe("2–3. another person's emergency now, and ambiguous calls for help: the urgent question, an alert only on yes", () => {
  it.each([
    ["English", "My husband has chest pain", "yes"],
    ["Hindi", "मेरे पति को सीने में दर्द है", "हाँ"],
    ["Telugu", "మా ఆయనకు ఛాతీ నొప్పిగా ఉంది", "అవును"],
    ["Hinglish", "Mere pati ko chest mein pain ho raha hai", "haan"],
    ["Tenglish", "Maa aayanaki chest lo pain ga undi", "avunu"],
    ["English, help me please", "Help me, please", "yes"],
    ["Hinglish, help", "Mujhe madad chahiye, please", "haan"],
  ])("%s", async (_, text, yes) => {
    const e = await elder();
    const q = await say(e, text, `q-${text}`, 0, guessing(null));
    expect(q).toMatchObject({ care: { kind: "clarify", detail: { reason: "emergency_check" } } });
    expect(await alerts()).toHaveLength(0);
    const y = await say(e, yes, `y-${text}`, 10, guessing(null));
    expect(y).toMatchObject({ guidance: "fixed" });
    expect(await alerts()).toHaveLength(1);
  });

  it.each([
    ["English", "My friend had chest pain yesterday"],
    ["Hinglish", "Meri saheli ko kal chest pain tha"],
    ["Telugu", "మా స్నేహితురాలికి నిన్న ఛాతీ నొప్పి వచ్చింది."],
  ])("another person's past symptom: no alert and no urgent question (%s)", async (_, text) => {
    const e = await elder();
    const out = await say(e, text, `p-${text}`, 0, guessing(null));
    expect(out).not.toMatchObject({ care: { detail: { reason: "emergency_check" } } });
    expect(out).not.toMatchObject({ guidance: "fixed" });
    expect(await alerts()).toHaveLength(0);
  });

  it.each([
    ["Hindi", "मैं गिर गई, उठ नहीं पा रही"],
    ["Telugu", "నేను కింద పడిపోయాను, లేవలేకపోతున్నాను"],
  ])("a fall split by a comma raises the alert at once (%s)", async (_, text) => {
    const e = await elder();
    expect(await say(e, text, `f-${text}`, 0, guessing(null))).toMatchObject({ guidance: "fixed" });
    expect(await alerts()).toHaveLength(1);
  });
});
