import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
const NOW = new Date("2026-11-28T06:45:00Z");

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const { code } = await createInvite((await resolveSession(demo.token))!, "elder");
  const a = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await getDb().update(schema.users).set({ preferredLanguage: "te-IN", onboardedAt: new Date() }).where(eq(schema.users.id, a.userId));
  return a;
}
const ORDINARY = JSON.stringify({ mode: "continue", emotion: "warm", text: "ఈరోజు వాతావరణం బాగుంది. మీరు తోటలో కూర్చోండి." });
const p: VoiceProviders = {
  stt: { transcribe: async () => ({ text: "x", languageCode: "te-IN", languageProbability: 1 }) },
  chat: { reply: async () => ORDINARY },
  tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
};

describe("speculative preparation (VOICE_STREAMING)", () => {
  it("a prepared turn writes nothing until committed, and nothing at all if cancelled", async () => {
    const a = await elder();
    const turns = async () => (await getDb().select().from(schema.conversationTurns)).length;
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const run = runVoiceTurn({ actor: a, providers: p, input: { text: "ఈరోజు ఎండగా ఉంది" }, idempotencyKey: "st-0008", now: NOW, beforeCommit: () => gate });
    await new Promise((r) => setTimeout(r, 400));
    expect(await turns()).toBe(0); // everything is ready, nothing is stored
    open();
    expect((await run).status).toBe("ok");
    expect(await turns()).toBe(2);
    const stop = new AbortController();
    const cancelled = runVoiceTurn({ actor: a, providers: p, input: { text: "మళ్ళీ చెప్పండి ఏదైనా" }, idempotencyKey: "st-0009", now: NOW, signal: stop.signal, beforeCommit: () => new Promise<void>((_, rej) => stop.signal.addEventListener("abort", () => rej(new Error("cancelled"))) ) });
    await new Promise((r) => setTimeout(r, 400));
    stop.abort();
    await expect(cancelled).rejects.toThrow();
    expect(await turns()).toBe(2);
  });
});