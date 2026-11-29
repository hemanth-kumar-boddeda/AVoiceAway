import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { languageFromScript } from "@/server/voice/language";
import { runVoiceTurn, type VoiceProviders } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Behaviour under test: once the elder has chosen a language the whole conversation stays in it, whatever language the
// recogniser reports for a name, a medicine, a number or an English word; the model is asked again if it drifts; an explicit
// spoken request still changes the language.
const WAV = new Uint8Array(44 + 32_000);

async function elderIn(language: "te-IN" | "hi-IN" | "en-IN", onboarding: { step: string } | null) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await getDb().update(schema.users).set({ preferredLanguage: language, uiLanguage: language, onboardedAt: onboarding ? null : new Date(), voiceOnboarding: onboarding }).where(eq(schema.users.id, elder.userId));
  return elder;
}

const heard = (text: string, languageCode: string) =>
  ({ transcribe: async () => ({ text, languageCode, languageProbability: 0.9 }) }) as VoiceProviders["stt"];

function providers(stt: VoiceProviders["stt"], replies: string[] = ["{\"mode\":\"continue\",\"emotion\":\"warm\",\"text\":\"అవునా, చెప్పండి.\"}"]) {
  let i = 0;
  const calls = { chat: 0 };
  const p = { stt, chat: { reply: async () => (calls.chat++, replies[Math.min(i++, replies.length - 1)]) }, tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/wav" as const }) } } as unknown as VoiceProviders;
  return { p, calls };
}

describe("language stays as chosen", () => {
  it("Telugu onboarding: a name the recogniser calls English is still asked about in Telugu", async () => {
    const elder = await elderIn("te-IN", { step: "name" });
    const { p } = providers(heard("My name is Rajinikanth", "en-IN"));
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "k1" });
    expect(out.status).toBe("ok");
    if (out.status !== "ok") return;
    expect(languageFromScript(out.reply)).toBe("te-IN");
    expect(out.replyLanguage).toBe("te-IN");
  });

  it("Hindi onboarding: a name the recogniser calls English keeps Hindi questions", async () => {
    const elder = await elderIn("hi-IN", { step: "name" });
    const { p } = providers(heard("Rajesh Kumar", "en-IN"));
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "k2" });
    if (out.status !== "ok") throw new Error("not ok");
    expect(languageFromScript(out.reply)).toBe("hi-IN");
  });

  it("English stays English when a Telugu word is heard", async () => {
    const elder = await elderIn("en-IN", { step: "name" });
    const { p } = providers(heard("Lakshmi", "te-IN"));
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "k3" });
    if (out.status !== "ok") throw new Error("not ok");
    expect(languageFromScript(out.reply)).toBeNull();
    expect(out.replyLanguage).toBe("en-IN");
  });

  it("everyday chat: a Telugu elder who says a short English phrase is answered in Telugu; a drifting model is asked again", async () => {
    const elder = await elderIn("te-IN", null);
    const drift = "{\"mode\":\"continue\",\"emotion\":\"warm\",\"text\":\"Oh that is lovely, did you take your tablet this morning with some water?\"}";
    const good = "{\"mode\":\"continue\",\"emotion\":\"warm\",\"text\":\"అవునా! చాలా బాగుంది.\"}";
    const { p, calls } = providers(heard("Good morning", "en-IN"), [drift, good]);
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "k4" });
    if (out.status !== "ok") throw new Error("not ok");
    expect(calls.chat).toBe(2);
    expect(out.replyLanguage).toBe("te-IN");
    expect(out.reply).toContain("బాగుంది");
  });

  it("a model that keeps drifting is replaced by a fixed sentence in the chosen language", async () => {
    const elder = await elderIn("hi-IN", null);
    const drift = "{\"mode\":\"continue\",\"emotion\":\"warm\",\"text\":\"Oh that is lovely, how was your breakfast today my friend?\"}";
    const { p } = providers(heard("hello there", "en-IN"), [drift, drift]);
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "k5" });
    if (out.status !== "ok") throw new Error("not ok");
    expect(languageFromScript(out.reply)).toBe("hi-IN");
  });

  it("an explicit spoken request changes the language and it stays changed", async () => {
    const elder = await elderIn("te-IN", null);
    const ask = providers(heard("Please speak in Hindi", "en-IN"));
    const first = await runVoiceTurn({ actor: elder, providers: ask.p, input: { wav: WAV }, idempotencyKey: "k6" });
    if (first.status !== "ok") throw new Error("not ok");
    expect(languageFromScript(first.reply)).toBe("hi-IN");
    const [u] = await getDb().select().from(schema.users).where(eq(schema.users.id, elder.userId));
    expect(u.preferredLanguage).toBe("hi-IN");
    const next = providers(heard("Good evening", "en-IN"), ["{\"mode\":\"continue\",\"emotion\":\"warm\",\"text\":\"नमस्ते जी, कैसे हैं आप?\"}"]);
    const second = await runVoiceTurn({ actor: elder, providers: next.p, input: { wav: WAV }, idempotencyKey: "k7" });
    if (second.status !== "ok") throw new Error("not ok");
    expect(second.replyLanguage).toBe("hi-IN");
  });
});
