import { and, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession, type SessionUser } from "@/server/auth/sessions";
import { CARE_SHARING_CONSENT } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { quietPrompt, startOnboarding } from "@/server/voice/onboarding";
import { runVoiceTurn, type VoiceProviders } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Behaviour under test: there is no spoken questionnaire. Conversation works from the first turn; the model only PROPOSES profile facts,
// sharing and answers to a pending question, and code decides what is written. The utterances are those of the 2026-12-08 phone test.
async function freshElder(leftover: object | null = null) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test", kind: "fresh" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await getDb().update(schema.users).set({ onboardedAt: null, voiceOnboarding: leftover }).where(eq(schema.users.id, elder.userId));
  return elder;
}

const systems: string[] = [];
let n = 0;
/** One turn. `model` is the JSON the conversation model answers with (any other model call gets an unusable answer). */
async function say(elder: SessionUser, text: string, model: Record<string, unknown> = {}, unheard = false) {
  const providers = {
    chat: {
      reply: async ({ system }: { system: string }) => {
        if (!system.includes("You are AVoiceAway")) return '{"op":"none"}';
        systems.push(system);
        return JSON.stringify({ mode: "continue", emotion: "warm", text: "అవునా, చాలా బాగుంది అండి.", ...model });
      },
    },
  } as unknown as VoiceProviders;
  const before = systems.length;
  const out = await runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: `t-${n++}`, unheard });
  if (out.status !== "ok") throw new Error("not ok");
  return { ...out, modelUsed: systems.length > before };
}

const user = async (e: SessionUser) => (await getDb().select().from(schema.users).where(eq(schema.users.id, e.userId)))[0];
const memories = (e: SessionUser) => getDb().select().from(schema.elderMemories).where(eq(schema.elderMemories.elderId, e.userId));
const sharing = async (e: SessionUser) =>
  (await getDb().select().from(schema.consents).where(and(eq(schema.consents.elderId, e.userId), eq(schema.consents.kind, CARE_SHARING_CONSENT.kind), isNull(schema.consents.revokedAt)))).length;
const lastAsked = (e: SessionUser, text: string) =>
  getDb().insert(schema.conversationTurns).values({ householdId: e.householdId, elderId: e.userId, role: "assistant", text, language: "te-IN" });
const askShare = (e: SessionUser) => say(e, "నేను చెప్పేవి మా అమ్మాయికి కూడా తెలియాలి", { sharing: "start" });
const pendingMemory = (e: SessionUser) =>
  getDb().insert(schema.pendingCareActions).values({ householdId: e.householdId, elderId: e.userId, kind: "memory", payload: { op: "remember", kind: "interest", label: "వంట", value: "వంట చేయడం", grantConsent: true }, expiresAt: new Date(Date.now() + 300_000) });

describe("conversation first", () => {
  it("greets once, shortly, as an AI, and needs nothing else before talking", async () => {
    const elder = await freshElder();
    const opener = await startOnboarding(elder);
    expect(opener?.text).toContain("AI");
    // Intentional (3e0952c): the opener says it is an AI, that the words are saved, and asks the name; it still asks nothing else.
    expect(opener?.text).toMatch(/సేవ్/);
    expect(opener?.text).toMatch(/పేరు/);
    expect(opener?.text).not.toMatch(/హిందీ|ఇంగ్లీష్|వయసు|మందు/);
    expect((await user(elder)).onboardedAt).not.toBeNull();
    expect(await startOnboarding(elder)).toBeNull();
    expect(await sharing(elder)).toBe(0);
  });

  it("answers what was actually said, even with a half-finished scripted setup stored", async () => {
    const elder = await freshElder({ step: "meds" });
    const out = await say(elder, "ఈరోజు ఉదయం కొంచెం నడిచాను, చాలా హాయిగా అనిపించింది.");
    expect(out.modelUsed).toBe(true);
    expect(out.reply).toContain("బాగుంది");
    expect(await getDb().select().from(schema.medicationDrafts)).toHaveLength(0);
  });

  it("recognises an emergency before anything else, with setup unfinished", async () => {
    const elder = await freshElder({ step: "age" });
    const out = await say(elder, "నాకు ఛాతిలో నొప్పిగా ఉంది, ఊపిరి ఆడటం లేదు");
    expect(out.guidance).toBe("fixed");
    expect(out.modelUsed).toBe(false);
  });
});

describe("optional profile facts", () => {
  it("takes the first వద్దు to an age question as declined, and does not offer age to the model again", async () => {
    const elder = await freshElder();
    await lastAsked(elder, "మీ వయసు ఎంత అండి?");
    await say(elder, "వద్దు.");
    expect((await user(elder)).voiceOnboarding).toEqual({ declined: ["age"] });
    expect((await user(elder)).ageYears).toBeNull();
    await say(elder, "ఈరోజు వాతావరణం బాగుంది");
    expect(systems.at(-1)).toMatch(/declined[^\n]*age/i);
    expect(systems.at(-1)).not.toMatch(/may ask[^\n]*\bage\b/i);
  });

  it("does not treat a వద్దు to some other question as declining anything", async () => {
    const elder = await freshElder();
    await lastAsked(elder, "టీ తాగుతారా అండి?");
    await say(elder, "వద్దు");
    expect((await user(elder)).voiceOnboarding).toBeNull();
  });

  it("saves a name only when the person is giving their own", async () => {
    const elder = await freshElder();
    await say(elder, "నా కూతురు పేరు స్నేహ.", { profile: { name: "స్నేహ" } });
    expect((await user(elder)).preferredName).toBeNull();
    await say(elder, "నా పేరు లక్ష్మి.", { profile: { name: "లక్ష్మి" } });
    expect((await user(elder)).preferredName).toBe("లక్ష్మి");
  });

  it("saves an age only when that number was said about age", async () => {
    const elder = await freshElder();
    await say(elder, "బస్సు నంబర్ 52 వచ్చింది", { profile: { age: 52 } });
    expect((await user(elder)).ageYears).toBeNull();
    await lastAsked(elder, "మీ వయసు ఎంత అండి?");
    await say(elder, "52.", { profile: { age: 72 } });
    expect((await user(elder)).ageYears).toBeNull();
    await lastAsked(elder, "మీ వయసు ఎంత అండి?");
    await say(elder, "52.", { profile: { age: 52 } });
    expect((await user(elder)).ageYears).toBe(52);
  });
});

describe("questions about other people", () => {
  it("never takes a relative's name as the elder's own", async () => {
    const elder = await freshElder();
    await lastAsked(elder, "మీ కూతురు పేరు ఏంటి అండి?");
    await say(elder, "స్నేహ", { profile: { name: "స్నేహ" } });
    expect((await user(elder)).preferredName).toBeNull();
  });

  it("does not take a no to a memory question as declining the name", async () => {
    const elder = await freshElder();
    await lastAsked(elder, "గుర్తు పెట్టుకోమంటారా: పేరు, స్నేహ?");
    await pendingMemory(elder);
    await say(elder, "వద్దు");
    expect((await user(elder)).voiceOnboarding).toBeNull();
  });
});

describe("family sharing", () => {
  it("is asked as its own question and granted only by a clear yes to it", async () => {
    for (const yes of ["ఆ", "అవును చెప్పండి", "ఆ, వాళ్ళకి చెప్పు", "హా పంచుకో"]) {
      const elder = await freshElder();
      const asked = await askShare(elder);
      expect(asked.reply).toContain("పంచుకోవచ్చా");
      expect(await sharing(elder)).toBe(0);
      await say(elder, yes);
      expect(await sharing(elder), yes).toBe(1);
    }
  });

  it("is not granted by an unclear answer, even when the model reads it as yes; it asks once more, then lets it go", async () => {
    const elder = await freshElder();
    await askShare(elder);
    const again = await say(elder, "ఆ చూద్దాం లే", { confirm: "yes" });
    expect(again.reply).toMatch(/అవునా, కాదా/);
    expect(await sharing(elder)).toBe(0);
    await say(elder, "ఆ చూద్దాం లే", { confirm: "yes" });
    await say(elder, "అవును");
    expect(await sharing(elder)).toBe(0);
  });

  it("is not granted by a later, a topic change, or agreement with something else", async () => {
    const elder = await freshElder();
    await askShare(elder);
    await say(elder, "తర్వాత వాళ్ళకి చెప్పు");
    await say(elder, "అవును");
    expect(await sharing(elder)).toBe(0);
    await askShare(elder);
    const other = await say(elder, "ఈరోజు పప్పు చేశాను");
    expect(other.reply).toContain("బాగుంది");
    await say(elder, "అవును");
    expect(await sharing(elder)).toBe(0);
  });

  it("is not granted when the model only claims it, and stops when asked", async () => {
    const elder = await freshElder();
    const out = await say(elder, "సరే", { sharing: "granted", text: "మీ కుటుంబానికి చెప్పేశాను." });
    expect(await sharing(elder)).toBe(0);
    expect(out.reply).not.toContain("చెప్పేశాను");
    await askShare(elder);
    await say(elder, "అవును");
    await say(elder, "ఇక వాళ్ళకి ఏమీ చూపించకు", { sharing: "stop" });
    expect(await sharing(elder)).toBe(0);
  });
});

describe("answers to a pending memory question", () => {
  it.each(["ఆ గుర్తుపెట్టుకో.", "ఆ, గుర్తుపెట్టుకో.", "మర్చిపోవద్దు", "అవును గుర్తుంచుకోండి"])("keeps it on %s", async (words) => {
    const elder = await freshElder();
    await pendingMemory(elder);
    await say(elder, words);
    expect(await memories(elder)).toHaveLength(1);
  });

  it("keeps it when the model reads other wording as yes", async () => {
    const elder = await freshElder();
    await pendingMemory(elder);
    await say(elder, "తప్పకుండా ఉంచేయండి", { confirm: "yes" });
    expect(await memories(elder)).toHaveLength(1);
  });

  it("keeps nothing, and claims no refusal, when the person talks about something else", async () => {
    const elder = await freshElder();
    await pendingMemory(elder);
    const out = await say(elder, "ఈరోజు పప్పు చేశాను");
    expect(out.reply).not.toContain("గుర్తు పెట్టుకోలేదు");
    expect(await memories(elder)).toHaveLength(0);
  });

  it("keeps nothing when the words refuse, whatever the model says", async () => {
    const elder = await freshElder();
    await pendingMemory(elder);
    await say(elder, "అది గుర్తు పెట్టుకోవద్దు", { confirm: "yes" });
    expect(await memories(elder)).toHaveLength(0);
  });
});

describe("medicine records stay strict", () => {
  it("never records a medicine because the model read an unclear answer as yes", async () => {
    const elder = await freshElder();
    await getDb().insert(schema.pendingCareActions).values({ householdId: elder.householdId, elderId: elder.userId, kind: "medication_report", payload: {}, expiresAt: new Date(Date.now() + 300_000) });
    await say(elder, "ఆ చూద్దాం", { confirm: "yes" });
    expect(await getDb().select().from(schema.medicationReports)).toHaveLength(0);
  });
});

const drafts = (e: SessionUser) => getDb().select().from(schema.medicationDrafts).where(eq(schema.medicationDrafts.elderId, e.userId));

describe("a question that was talked over", () => {
  it("is asked again instead of being authorised by the yes", async () => {
    const elder = await freshElder();
    const asked = await askShare(elder);
    const again = await say(elder, "ఆ", {}, true);
    expect(again.reply).toBe(asked.reply);
    expect(await sharing(elder)).toBe(0);
    await say(elder, "అవును"); // heard in full this time
    expect(await sharing(elder)).toBe(1);
  });

  it("also ignores a yes that only the model heard, for memory", async () => {
    const elder = await freshElder();
    await pendingMemory(elder);
    await say(elder, "తప్పకుండా ఉంచేయండి", { confirm: "yes" }, true);
    expect(await memories(elder)).toHaveLength(0);
  });

  it("still takes a no", async () => {
    const elder = await freshElder();
    await askShare(elder);
    await say(elder, "వద్దు", {}, true);
    await say(elder, "అవును");
    expect(await sharing(elder)).toBe(0);
  });
});

describe("wait", () => {
  it("pauses without ending, asking the model, or losing the question", async () => {
    const elder = await freshElder();
    await askShare(elder);
    const out = await say(elder, "ఒక్క నిమిషం");
    expect(out.control).toBe("pause");
    expect(out.modelUsed).toBe(false);
    await say(elder, "అవును");
    expect(await sharing(elder)).toBe(1);
  });
});

describe("speech that came out in another script", () => {
  it("is asked to be repeated and writes nothing", async () => {
    const elder = await freshElder();
    await startOnboarding(elder);
    await askShare(elder);
    const out = await say(elder, "ಹಾ, ಉದಯಾನ್ನೇ ನಡೆಸ್ತೇನೆ ನಾನು.", { sharing: "start", profile: { name: "x" }, new_medicine: { name: "x" } });
    expect(out.modelUsed).toBe(false);
    expect(out.reply).toContain("ఇంకోసారి");
    expect(await sharing(elder)).toBe(0);
    expect(await memories(elder)).toHaveLength(0);
    expect(await drafts(elder)).toHaveLength(0);
  });

  it("gives speech-to-text the chosen language once one is chosen", async () => {
    const elder = await freshElder();
    await startOnboarding(elder);
    const seen: (string | undefined)[] = [];
    const providers = { stt: { transcribe: async (_: Uint8Array, o?: { language?: string }) => (seen.push(o?.language), { text: "", languageCode: null, languageProbability: null }) } } as unknown as VoiceProviders;
    await runVoiceTurn({ actor: elder, providers, input: { wav: new Uint8Array(32_044) }, idempotencyKey: "stt-hint" });
    expect(seen).toEqual(["te-IN"]);
  });
});

describe("a regular medicine mentioned in conversation", () => {
  const proposal = { new_medicine: { name: "Telma", slots: ["morning", "night"] } };

  it("becomes a family-checked draft only after a yes, with only the times that were said", async () => {
    const elder = await freshElder();
    const asked = await say(elder, "నేను రోజూ ఉదయం Telma టాబ్లెట్ వేసుకుంటాను", proposal);
    expect(asked.reply).toContain("Telma");
    expect(await drafts(elder)).toHaveLength(0);
    await say(elder, "అవును");
    expect(await drafts(elder)).toMatchObject([{ heardName: "Telma", heardSlots: ["morning"], status: "draft" }]);
    expect(await getDb().select().from(schema.medicationReports)).toHaveLength(0);
  });

  it.each([
    ["ఈరోజు ఉదయం కొంచెం నడిచాను", { name: "నడక" }],
    ["మా అమ్మాయి పేరు Telma", { name: "Telma" }],
    ["ఉదయం Telma టాబ్లెట్ వేసుకున్నాను", { name: "Telma" }],
    ["రోజూ టాబ్లెట్ వేసుకుంటాను", { name: "Telma" }],
    ["I take Telma 40 every day", { name: "Telma 40" }],
  ])("is not proposed from: %s", async (words, new_medicine) => {
    const elder = await freshElder();
    await say(elder, words, { new_medicine });
    await say(elder, "అవును");
    expect(await drafts(elder)).toHaveLength(0);
  });

  it("is not saved by a no, or by a model-only yes", async () => {
    const elder = await freshElder();
    await say(elder, "నేను రోజూ ఉదయం Telma టాబ్లెట్ వేసుకుంటాను", proposal);
    await say(elder, "చూద్దాం", { confirm: "yes" });
    await say(elder, "అవును");
    expect(await drafts(elder)).toHaveLength(0);
  });
});

describe("silence", () => {
  it("gets one gentle prompt that raises no alert and closes any open question", async () => {
    const elder = await freshElder();
    await askShare(elder);
    const prompt = await quietPrompt(elder);
    expect(prompt.text.length).toBeLessThan(80);
    await say(elder, "అవును");
    expect(await sharing(elder)).toBe(0);
    expect(await getDb().select().from(schema.alerts)).toHaveLength(0);
  });
});
