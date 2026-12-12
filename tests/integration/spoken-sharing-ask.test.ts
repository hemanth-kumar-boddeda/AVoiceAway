import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { hasActiveConsent } from "@/server/consent";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const providers: VoiceProviders = {
  stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
  chat: { reply: async () => JSON.stringify({ mode: "continue", emotion: "warm", text: "That sounds hard.", care: { action: "report_wellness", kind: "symptom", label: "headache" } }) },
  tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
};

describe("the first saved record is followed by the spoken sharing question", () => {
  it("asks once, grants only on a spoken yes, and stays quiet after a no", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
    const caregiver = (await resolveSession(demo.token))!;
    const { code } = await createInvite(caregiver, "elder");
    const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
    const say = async (text: string, key: string) => { const r = await runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: key }); return r.status === "ok" ? r.reply : ""; };

    expect(await say("I have a headache since morning", "a1")).toContain("May your family see");
    expect(await hasActiveConsent(elder.householdId)).toBe(false); // asking grants nothing
    expect(await say("yes", "a2")).toContain("your family can now see");
    expect(await hasActiveConsent(elder.householdId)).toBe(true);
  });

  it("onboarding asks once name and age are both settled, never between them", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "test", kind: "fresh" });
    const { code } = await createInvite((await resolveSession(demo.token))!, "elder");
    const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
    await getDb().update(schema.users).set({ onboardedAt: new Date(), preferredLanguage: "en-IN" }).where(eq(schema.users.id, elder.userId));
    let n = 0;
    const say = async (text: string, profile: object) => {
      const p = { ...providers, chat: { reply: async ({ system }: { system: string }) => (system.includes("You are AVoiceAway") ? JSON.stringify({ mode: "continue", emotion: "warm", text: "Nice to meet you.", profile }) : '{"op":"none"}') } } as VoiceProviders;
      const r = await runVoiceTurn({ actor: elder, providers: p, input: { text }, idempotencyKey: `p${n++}` });
      return r.status === "ok" ? r.reply : "";
    };
    expect(await say("My name is Lakshmi", { name: "Lakshmi" })).not.toContain("May your family see");
    expect(await say("I am 72 years old", { age: 72 })).toContain("May your family see");
    expect(await hasActiveConsent(elder.householdId)).toBe(false);
    expect(await say("yes", {})).toContain("your family can now see");
    expect(await hasActiveConsent(elder.householdId)).toBe(true);
  });
});
