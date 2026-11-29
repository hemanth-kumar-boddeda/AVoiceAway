import { eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/voice/turn";
import { runVoiceTurn } from "@/server/voice/turn";
import { loadOnboarding, startOnboarding } from "@/server/voice/onboarding";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function freshElder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await getDb().update(schema.users).set({ onboardedAt: null, voiceOnboarding: null }).where(eq(schema.users.id, elder.userId));
  return { caregiver, elder };
}

const calls = { chat: 0, stt: 0 };
const providers: VoiceProviders = {
  stt: { transcribe: async () => (calls.stt++, { text: "", languageCode: null, languageProbability: 0 }) },
  chat: { reply: async () => (calls.chat++, "model should not be used") },
  tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/wav" as const }) },
} as unknown as VoiceProviders;

describe("spoken onboarding through the voice turn", () => {
  it("runs the whole setup by speech with no model call, drafts medicines only, and shares only after a spoken yes", async () => {
    calls.chat = 0;
    const { elder } = await freshElder();
    const opener = await startOnboarding(elder);
    expect(opener?.text).toMatch(/AVoiceAway|ఎ వాయిస్|वॉइस/);
    expect((await loadOnboarding(elder.userId)).state).toEqual({ step: "language" });
    // asking again just repeats the current question
    expect((await startOnboarding(elder))?.text).toBe(opener!.text);

    const say = async (text: string, n: number) => runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: `ob-${n}` });
    const lines = ["English", "my name is Lakshmi", "yes", "72", "call me Amma", "a woman's voice", "Telma", "morning", "no", "my daughter Priya", "yes", "old film songs", "yes", "morning walk", "yes", "yes", "yes"];
    const outs = [];
    for (const [i, t] of lines.entries()) outs.push(await say(t, i));
    expect(outs.every((o) => o.status === "ok")).toBe(true);
    expect(calls.chat).toBe(0);
    expect(outs.at(-1)).toMatchObject({ care: { kind: "recorded", detail: { what: "onboarding" } } });

    const [u] = await getDb().select().from(schema.users).where(eq(schema.users.id, elder.userId));
    expect(u).toMatchObject({ preferredName: "Lakshmi", ageYears: 72, companionAddress: "amma", preferredLanguage: "en-IN", voiceOnboarding: null });
    expect(u.onboardedAt).not.toBeNull();

    const drafts = await getDb().select().from(schema.medicationDrafts).where(eq(schema.medicationDrafts.elderId, elder.userId));
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ heardName: "Telma", heardSlots: ["morning"], status: "draft" });
    // A draft is never on the medicine list and never gets reminders.
    const added = (await getDb().select().from(schema.medications).where(eq(schema.medications.elderId, elder.userId))).filter((m) => m.name === "Telma");
    expect(added).toHaveLength(0);

    const active = await getDb().select().from(schema.consents).where(isNull(schema.consents.revokedAt));
    expect(active.length).toBeGreaterThan(0);
    expect(u.companionVoice).toBe("female");
    // Remembered only after each spoken yes, under the elder's own memory consent.
    const mems = await getDb().select().from(schema.elderMemories).where(eq(schema.elderMemories.elderId, elder.userId));
    expect(mems.map((m) => `${m.kind}:${m.value}`).sort()).toEqual(["family:Priya", "interest:interest", "routine:daily routine"]);
    expect(active.some((c) => c.kind === "remember_preferences")).toBe(true);
  });

  it("does not share when the elder says no, and a household with no yes has no active consent", async () => {
    const { elder } = await freshElder();
    await getDb().delete(schema.consents);
    await startOnboarding(elder);
    const say = (text: string, n: number) => runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: `no-${n}` });
    for (const [i, t] of ["English", "skip", "skip", "respectful", "skip", "none", "skip", "no", "no"].entries()) await say(t, i);
    const [u] = await getDb().select().from(schema.users).where(eq(schema.users.id, elder.userId));
    expect(u.onboardedAt).not.toBeNull();
    expect(await getDb().select().from(schema.consents).where(isNull(schema.consents.revokedAt))).toHaveLength(0);
    expect(await getDb().select().from(schema.elderMemories).where(eq(schema.elderMemories.elderId, elder.userId))).toHaveLength(0);
  });

  it("keeps nothing it was told when the person says no to remembering, and speaks the man's Hindi forms for the man's voice", async () => {
    const { elder } = await freshElder();
    await startOnboarding(elder);
    const say = (text: string, n: number) => runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: `hm-${n}` });
    await say("Hindi", 0);
    await say("skip", 1);
    await say("skip", 2);
    await say("नाम से सम्मान के साथ", 3);
    const out = await say("पुरुष की आवाज़", 4);
    const reply = out.status === "ok" ? out.reply : "";
    expect(reply).toMatch(/बोलूँगा/);
    expect(reply).not.toMatch(/बोलूँगी/);
    await say("none", 5);
    await say("my daughter Priya", 6);
    await say("no", 7);
    expect(await getDb().select().from(schema.elderMemories).where(eq(schema.elderMemories.elderId, elder.userId))).toHaveLength(0);
  });

  it("does nothing once setup is finished", async () => {
    const { elder } = await freshElder();
    await getDb().update(schema.users).set({ onboardedAt: new Date() }).where(eq(schema.users.id, elder.userId));
    expect(await startOnboarding(elder)).toBeNull();
  });
});

describe("natural speech during setup", () => {
  it("accepts corrections, mixed-language answers, repeated medicines and an interrupted session", async () => {
    const { elder } = await freshElder();
    await startOnboarding(elder);
    const say = (text: string, n: number) => runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: `mx-${n}` });
    await say("telugu please", 0);
    await say("na peru Ravi", 1); // romanized Telugu
    await say("kaadu", 2); // "no": asks the name again
    expect((await loadOnboarding(elder.userId)).state).toMatchObject({ step: "name" });
    await say("my name is Ravi Kumar", 3);
    await say("avunu", 4); // "yes" in Telugu
    expect((await loadOnboarding(elder.userId)).state).toMatchObject({ step: "age" });
    const [mid] = await getDb().select().from(schema.users).where(eq(schema.users.id, elder.userId));
    expect(mid.preferredName).toBe("Ravi Kumar");
    await say("skip", 5);
    await say("Amma", 6);
    await say("woman", 12);
    await say("Telma", 7);
    await say("morning", 8);
    await say("haan", 9); // another medicine, in Hindi
    await say("Telma", 10);
    await say("subah", 11);
    expect(await getDb().select().from(schema.medicationDrafts).where(eq(schema.medicationDrafts.elderId, elder.userId))).toHaveLength(1);
    // the session drops here; coming back asks the same question again, nothing is lost
    const resumed = await startOnboarding(elder);
    expect((await loadOnboarding(elder.userId)).state).toMatchObject({ step: "meds_more" });
    expect(resumed?.text).toBeTruthy();
    const [u] = await getDb().select().from(schema.users).where(eq(schema.users.id, elder.userId));
    expect(u).toMatchObject({ preferredName: "Ravi Kumar", ageYears: null });
  });
});
