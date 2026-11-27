import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { consumeRateLimit } from "@/server/rate-limit";
import type { ChatProvider, TtsProvider, VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn, synthesizeTurnStream } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function pairedElder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
}

function setup(replies: string[]) {
  const log = { chat: 0, histories: [] as { role: string; content: string }[][] };
  let i = 0;
  const chat: ChatProvider = { reply: async (input) => { log.chat++; log.histories.push(input.messages); return replies[Math.min(i++, replies.length - 1)]; } };
  const providers: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "te-IN", languageProbability: 1 }) },
    chat,
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { providers, log };
}
const reply = (mode: string, emotion: string, text: string) => JSON.stringify({ mode, emotion, text });

describe("structured replies", () => {
  it("stores mode and emotion, keeps tags out of the stored words, and returns them on replay", async () => {
    const elder = await pairedElder();
    const { providers } = setup([reply("listen", "soft", "[sighs] అయ్యో... అవునా.")]);
    const out = await runVoiceTurn({ actor: elder, providers, input: { text: "I feel a bit low today" }, idempotencyKey: "sc-1" });
    expect(out).toMatchObject({ status: "ok", reply: "అయ్యో... అవునా.", mode: "listen", emotion: "soft", guidance: null });
    const rows = await getDb().select().from(schema.conversationTurns);
    const assistant = rows.find((r) => r.role === "assistant")!;
    expect([assistant.text, assistant.mode, assistant.emotion]).toEqual(["అయ్యో... అవునా.", "listen", "soft"]);
    const again = await runVoiceTurn({ actor: elder, providers, input: { text: "I feel a bit low today" }, idempotencyKey: "sc-1" });
    expect(again).toMatchObject({ replayed: true, mode: "listen", emotion: "soft" });
  });

  it("the model sees plain words from earlier turns, never JSON or tags", async () => {
    const elder = await pairedElder();
    const { providers, log } = setup([reply("ask", "warm", "అవునా, బాగుంది. ఏం తిన్నారు?"), reply("continue", "joy", "బాగుంది.")]);
    await runVoiceTurn({ actor: elder, providers, input: { text: "good morning" }, idempotencyKey: "sc-2a" });
    await runVoiceTurn({ actor: elder, providers, input: { text: "I had idli" }, idempotencyKey: "sc-2b" });
    expect(log.histories[1].find((m) => m.role === "assistant")!.content).toBe("అవునా, బాగుంది. ఏం తిన్నారు?");
  });

  it("does not ask two questions in a row", async () => {
    const elder = await pairedElder();
    const { providers } = setup([reply("ask", "warm", "అవునా, బాగుంది. ఏం తిన్నారు?"), reply("ask", "warm", "బాగుంది. టీ తాగారా?")]);
    await runVoiceTurn({ actor: elder, providers, input: { text: "good morning" }, idempotencyKey: "sc-3a" });
    const second = await runVoiceTurn({ actor: elder, providers, input: { text: "I had idli" }, idempotencyKey: "sc-3b" });
    expect(second).toMatchObject({ status: "ok", reply: "బాగుంది.", mode: "continue" });
  });

  it("an emergency is fixed guidance: no model call, labelled fixed, calm", async () => {
    const elder = await pairedElder();
    const { providers, log } = setup(["should not be called"]);
    const out = await runVoiceTurn({ actor: elder, providers, input: { text: "I have chest pain" }, idempotencyKey: "sc-4" });
    expect(log.chat).toBe(0);
    expect(out).toMatchObject({ status: "ok", guidance: "fixed", mode: "comfort", emotion: "calm" });
    expect(out.status === "ok" && out.reply).toMatch(/Call 112/);
    const replayed = await runVoiceTurn({ actor: elder, providers, input: { text: "I have chest pain" }, idempotencyKey: "sc-4" });
    expect(replayed).toMatchObject({ replayed: true, guidance: "fixed" });
  });

  it("speaks a stored reply with its stored emotion", async () => {
    const elder = await pairedElder();
    const { providers } = setup([reply("comfort", "soft", "అయ్యో, అలా అయిందా.")]);
    const out = await runVoiceTurn({ actor: elder, providers, input: { text: "my knee hurts" }, idempotencyKey: "sc-5" });
    const seen: unknown[] = [];
    const tts: TtsProvider = { speak: async () => ({ audio: new Uint8Array(), contentType: "audio/mpeg" }), stream: async (_t, _l, opts) => (seen.push(opts?.emotion), { body: new Response("x").body!, contentType: "audio/mpeg" }) };
    const res = await synthesizeTurnStream({ actor: elder, tts, turnId: out.status === "ok" ? out.turnId : "" });
    expect(seen).toEqual(["soft"]);
    expect(res.prerecorded).toBeUndefined();
  });
});

describe("credit counter", () => {
  it("counts an amount, not just requests, and refuses once the cap is passed", async () => {
    expect((await consumeRateLimit("credits-test", 10, 60, 6)).allowed).toBe(true);
    expect((await consumeRateLimit("credits-test", 10, 60, 4)).allowed).toBe(true);
    expect((await consumeRateLimit("credits-test", 10, 60, 1)).allowed).toBe(false);
  });
});
