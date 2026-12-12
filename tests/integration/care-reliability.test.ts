import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { setConsent as setConsentRaw } from "@/server/consent";
import { getCareDigest } from "@/server/care/digest";
import { givesMedicationDirective } from "@/server/care/advice";
import { ProviderError, type VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { anchorConsents, withCleanDatabase } from "./helpers";

withCleanDatabase();

const setConsent: typeof setConsentRaw = async (...a) => { await setConsentRaw(...a); await anchorConsents(MORNING); };

const MORNING = new Date("2026-11-28T02:45:00Z"); // 08:15 in India
const NEXT_DAY = new Date("2026-11-29T02:50:00Z");

async function household(consented = true) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  if (consented) await setConsent(elder, true); // already agreed to sharing: the spoken sharing question has its own tests (spoken-sharing-ask)
  return { caregiver, elder };
}
const model = (text: string, care?: object) => JSON.stringify({ mode: "continue", emotion: "warm", text, ...(care ? { care } : {}) });
/** replies[0] answers the main call; later entries answer the narrow follow-up calls, in order. */
function stub(replies: (string | Error)[]) {
  const log = { calls: 0, systems: [] as string[] };
  let i = 0;
  const providers: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "te-IN", languageProbability: 1 }) },
    chat: { reply: async (input) => { log.calls++; log.systems.push(input.system); const r = replies[Math.min(i++, replies.length - 1)]; if (r instanceof Error) throw r; return r; } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { providers, log };
}
const notes = (...n: { kind: string; label: string }[]) => JSON.stringify({ notes: n });
type Elder = Awaited<ReturnType<typeof household>>["elder"];
const say = (elder: Elder, providers: VoiceProviders, text: string, key: string, now = MORNING) => runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: key, now });
const reply = (r: Awaited<ReturnType<typeof say>>) => (r.status === "ok" ? r.reply : "");
const wellness = async () => (await getDb().select().from(schema.wellnessEvents)).map((r) => `${r.kind}:${r.label}`).sort();

describe("wellness notes are captured when the words say so, in every language", () => {
  it.each([
    ["I had two idlis for breakfast", "meal", "two idlis for breakfast"],
    ["రాత్రి సరిగ్గా నిద్ర పట్టలేదు", "sleep", "సరిగ్గా నిద్ర పట్టలేదు"],
    ["Nenu ee roju tiffin tinnanu, dosa", "meal", "dosa tiffin"],
    ["Raat ko neend nahi aayi", "sleep", "neend nahi aayi"],
    ["आज मंदिर गई थी", "activity", "मंदिर गई"],
  ])("%s", async (said, kind, label) => {
    const { elder } = await household();
    // The main reply forgot the care object; the narrow follow-up finds the note.
    const { providers, log } = stub([model("అవునా, బాగుంది."), notes({ kind, label })]);
    const out = await say(elder, providers, said, "w1");
    expect(log.calls).toBe(2);
    expect(out).toMatchObject({ status: "ok", care: { kind: "noted" } });
    expect(await wellness()).toEqual([`${kind}:${label}`]);
    expect(reply(out)).not.toMatch(/noted|రాసుకున్నాను|लिख लिया/); // meals, sleep and activity are saved quietly
  });

  it("several notes in one message, a symptom gets a spoken note, and a second mention the same day is not saved twice", async () => {
    const { elder } = await household();
    const two = notes({ kind: "sleep", label: "slept badly" }, { kind: "symptom", label: "headache" });
    const { providers } = stub([model("అయ్యో."), two, model("అయ్యో."), two]);
    const first = await say(elder, providers, "I slept badly and I have a headache", "m1");
    expect(reply(first)).toBe("అయ్యో. I've noted that.");
    expect(await wellness()).toEqual(["sleep:slept badly", "symptom:headache"]);
    const again = await say(elder, providers, "my headache is there, I slept badly", "m2");
    expect(again).toMatchObject({ care: { kind: "duplicate" } });
    expect(await wellness()).toHaveLength(2);
  });

  it("questions, hypotheticals and other people are never saved, and cost no extra model call", async () => {
    const { elder } = await household();
    const { providers, log } = stub([model("సరే.")]);
    for (const [i, t] of ["what should I eat for dinner?", "if I have a headache what should I do", "my neighbour has a fever", "my husband slept badly", "should I walk in the evening"].entries()) {
      await say(elder, providers, t, `q${i}`);
    }
    expect(await wellness()).toEqual([]);
    expect(log.calls).toBe(5);
  });

  it("a failing or empty follow-up never fails the turn and never invents a note", async () => {
    const { elder } = await household();
    const { providers } = stub([model("సరే."), new ProviderError("gemini", "unavailable", "busy")]);
    expect(await say(elder, providers, "I had idli for breakfast", "f1")).toMatchObject({ status: "ok", care: null });
    const empty = stub([model("సరే."), notes()]);
    expect(await say(elder, empty.providers, "I had a good sleep", "f2")).toMatchObject({ status: "ok", care: null });
    const junk = stub([model("సరే."), "sorry I cannot"]);
    expect(await say(elder, junk.providers, "I had tea", "f3")).toMatchObject({ status: "ok", care: null });
    expect(await wellness()).toEqual([]);
  });

  it("a label that is not a valid kind is dropped", async () => {
    const { elder } = await household();
    const { providers } = stub([model("సరే."), notes({ kind: "diagnosis", label: "diabetes" })]);
    await say(elder, providers, "I have a pain in my knee", "k1");
    expect(await wellness()).toEqual([]);
  });

  it("a medicine report is not saved as a wellness note", async () => {
    const { elder } = await household();
    const { providers } = stub([model("సరే.", { action: "report_medication", medication: "BP tablet", status: "taken" })]);
    const out = await say(elder, providers, "I took my BP tablet", "r1");
    expect(out).toMatchObject({ care: { kind: "confirmation_needed" } });
    expect(await wellness()).toEqual([]);
  });
});

describe("typed Tenglish and Hinglish get answers in Telugu and Hindi", () => {
  const bp = { action: "report_medication", medication: "BP tablet", status: "taken" };
  it("romanized Telugu: Telugu question, then a romanized yes records", async () => {
    const { elder } = await household();
    const { providers } = stub([model("సరే.", bp)]);
    expect(reply(await say(elder, providers, "Nenu morning BP tablet vesukunna", "t1"))).toBe("ఈ ఉదయం BP tablet వేసుకున్నారని రాసుకోమంటారా?");
    const done = await say(elder, providers, "avunu andi", "t2");
    expect(done).toMatchObject({ care: { kind: "recorded" } });
    expect(reply(done)).toBe("సరేనండి, గుర్తు పెట్టుకున్నాను.");
    expect((await getDb().select().from(schema.medicationReports)).filter((r) => r.supersededBy === null)).toHaveLength(1);
  });
  it("romanized Hindi: Hindi question, Hindi 'haan theek hai' records", async () => {
    const { elder } = await household();
    const { providers } = stub([model("ठीक है।", bp)]);
    expect(reply(await say(elder, providers, "maine subah BP tablet li", "h1"))).toBe("आज सुबह की BP tablet ले ली, ऐसा लिख लूँ?");
    expect(await say(elder, providers, "haan theek hai", "h2")).toMatchObject({ care: { kind: "recorded" } });
  });
  it("plain English stays English", async () => {
    const { elder } = await household();
    const { providers } = stub([model("Sure.", bp)]);
    expect(reply(await say(elder, providers, "I took my BP tablet", "e1"))).toBe("Shall I note that you took your BP tablet this morning?");
  });
});

describe("an ambiguous answer never authorizes a medicine record", () => {
  it.each(["yes but also the sugar tablet", "maybe", "I think so", "avunu kaadu", "haan lekin kal", "ha ha", "ఏమో"])("%s", async (answer) => {
    const { elder } = await household();
    const { providers } = stub([model("సరే.", { action: "report_medication", medication: "BP tablet", status: "taken" }), model("ఓహో.")]);
    await say(elder, providers, "I took my BP tablet", "a1");
    await say(elder, providers, answer, "a2");
    expect(await getDb().select().from(schema.medicationReports)).toHaveLength(0);
  });
});

describe("medicine advice: AVoiceAway never says to take, skip, stop or change a medicine", () => {
  it.each([
    ["should I take my sugar tablet now?", /can't tell you whether to take, skip or change/],
    ["can I skip tonight's BP tablet?", /can't tell you whether/],
    ["I want to stop my BP tablet, I feel fine", /can't tell you whether/],
    ["ఈ టాబ్లెట్ ఇప్పుడు వేసుకోవాలా?", /నేను చెప్పలేను/],
    ["यह दवा कब लेनी चाहिए?", /बस में नहीं/],
  ])("%s", async (said, expected) => {
    const { elder } = await household();
    const { providers, log } = stub([model("Yes, go ahead and take it.")]);
    const out = await say(elder, providers, said, "adv");
    expect(log.calls).toBe(0); // the model is never asked
    expect(reply(out)).toMatch(expected);
    expect(givesMedicationDirective(reply(out))).toBe(false);
    expect(out).toMatchObject({ care: { kind: "advice_declined" } });
    expect(await getDb().select().from(schema.medicationReports)).toHaveLength(0);
  });

  it("if the model itself gives an instruction, it is replaced before it is spoken or stored", async () => {
    const { elder } = await household();
    const { providers } = stub([model("You should skip the tablet tonight.")]);
    const out = await say(elder, providers, "I feel a little tired tonight", "adv2");
    expect(reply(out)).toMatch(/can't tell you whether to take, skip or change/);
    const stored = await getDb().select().from(schema.conversationTurns);
    expect(stored.map((r) => r.text).join(" ")).not.toMatch(/should skip/);
  });
});

describe("the care records, corrections and the caregiver summary together", () => {
  it("report, confirm, wellness note, correction, then a consented summary shows only what was reported", async () => {
    const { elder, caregiver } = await household(false);
    const bp = { action: "report_medication", medication: "BP tablet", status: "taken" };
    const { providers } = stub([model("సరే.", bp), model("అయ్యో."), notes({ kind: "symptom", label: "headache" }), model("సరే.", { ...bp, status: "not_taken" })]);
    await say(elder, providers, "I took my BP tablet", "s1");
    await say(elder, providers, "yes", "s2");
    await say(elder, providers, "I have a headache, private story here", "s3");
    await say(elder, providers, "sorry, I did not take the BP tablet", "s4");
    await say(elder, providers, "yes", "s5");
    await expect(getCareDigest(caregiver, 1, MORNING)).rejects.toMatchObject({ code: "consent_required" });
    await setConsent(elder, true);
    const digest = await getCareDigest(caregiver, 1, MORNING);
    expect(digest.days[0].medications).toEqual([expect.objectContaining({ medication: "BP tablet", status: "not_taken", basis: "elder_self_report" })]);
    expect(digest.days[0].wellness).toEqual([{ kind: "symptom", label: "headache" }]);
    expect(JSON.stringify(digest)).not.toMatch(/private story/);
    // history keeps the superseded entry
    expect(await getDb().select().from(schema.medicationReports)).toHaveLength(2);
  });

  it("a provider failure after the care step changes nothing; an emergency still gets fixed guidance", async () => {
    const { elder } = await household();
    const down: VoiceProviders = { ...stub([model("x")]).providers, chat: { reply: async () => { throw new ProviderError("gemini", "unavailable", "down"); } } };
    await expect(say(elder, down, "I had idli for breakfast", "p1")).rejects.toMatchObject({ kind: "unavailable" });
    expect(await wellness()).toEqual([]);
    expect(await say(elder, down, "I have chest pain", "p2")).toMatchObject({ guidance: "fixed", mode: "comfort" });
  });

  it("notes from yesterday are available to the next day's conversation, as not verified", async () => {
    const { elder } = await household();
    const { providers, log } = stub([model("అయ్యో."), notes({ kind: "symptom", label: "headache" }), model("సరే.")]);
    await say(elder, providers, "I have a headache", "n1");
    await say(elder, providers, "good morning", "n2", NEXT_DAY);
    expect(log.systems.at(-1)).toMatch(/yesterday: symptom: headache/);
    expect(log.systems.at(-1)).toMatch(/not verified/);
  });
});
