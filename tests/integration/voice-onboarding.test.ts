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
    const lines = ["English", "my name is Lakshmi", "yes", "72", "call me Amma", "Telma", "morning", "no", "yes", "yes"];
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
  });

  it("does not share when the elder says no, and a household with no yes has no active consent", async () => {
    const { elder } = await freshElder();
    await getDb().delete(schema.consents);
    await startOnboarding(elder);
    const say = (text: string, n: number) => runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: `no-${n}` });
    for (const [i, t] of ["English", "skip", "skip", "respectful", "none", "no", "no"].entries()) await say(t, i);
    const [u] = await getDb().select().from(schema.users).where(eq(schema.users.id, elder.userId));
    expect(u.onboardedAt).not.toBeNull();
    expect(await getDb().select().from(schema.consents).where(isNull(schema.consents.revokedAt))).toHaveLength(0);
  });

  it("does nothing once setup is finished", async () => {
    const { elder } = await freshElder();
    await getDb().update(schema.users).set({ onboardedAt: new Date() }).where(eq(schema.users.id, elder.userId));
    expect(await startOnboarding(elder)).toBeNull();
  });
});
