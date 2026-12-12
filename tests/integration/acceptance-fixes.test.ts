import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
const NOW = new Date("2026-11-28T02:45:00Z");
const reply = (text: string, extra: object = {}) => JSON.stringify({ mode: "continue", emotion: "warm", text, ...extra });
const rig = (answer: (n: number) => string) => {
  const systems: string[] = [];
  let n = 0;
  const p: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "te-IN", languageProbability: 1 }) },
    chat: { reply: async (a) => (systems.push(a.system), answer(n++)) },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { p, systems };
};
async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const { code } = await createInvite((await resolveSession(demo.token))!, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
}
let n = 0;
const say = (a: Awaited<ReturnType<typeof elder>>, p: VoiceProviders, text: string) => runVoiceTurn({ actor: a, providers: p, input: { text }, idempotencyKey: `af-${++n}`, now: NOW });

describe("session working memory (no persistent-memory consent needed)", () => {
  it("what was said 20 turns ago is still in front of the model, and nothing was stored as a memory", async () => {
    const a = await elder();
    const { p, systems } = rig(() => reply("సరే, చెప్పండి."));
    await say(a, p, "నా పేరు హేమంత్");
    await say(a, p, "మా అమ్మాయి పేరు పద్మ");
    for (let i = 0; i < 14; i++) await say(a, p, `ఈ రోజు వాతావరణం బాగుంది ${i}`);
    await say(a, p, "నా పేరు గుర్తుందా?");
    const last = systems.at(-1)!;
    expect(last).toContain("నా పేరు హేమంత్");
    expect(last).toContain("మా అమ్మాయి పేరు పద్మ");
    expect(await getDb().select().from(schema.elderMemories)).toHaveLength(0);
  });
  it("a new conversation after a long quiet gap starts empty", async () => {
    const a = await elder();
    const { p, systems } = rig(() => reply("సరే."));
    for (let i = 0; i < 16; i++) await say(a, p, i === 0 ? "మా అమ్మాయి పేరు పద్మ" : `కబుర్లు ${i}`);
    await getDb().update(schema.conversationTurns).set({ createdAt: new Date(Date.now() - 4 * 3_600_000) });
    await say(a, p, "నా కూతురి పేరు ఏమిటి?");
    expect(systems.at(-1)!).not.toContain("పద్మ");
  });
});

describe("show my day", () => {
  it.each(["నా రోజు ఎలా ఉందో చూపించు", "నా రోజు చూపించండి దయచేసి", "show me my day"])("%s opens My Day with fixed words, even with a question open and a medicine on the list", async (s) => {
    const a = await elder();
    const { p } = rig(() => reply("x"));
    const out = await say(a, p, s);
    if (out.status !== "ok") throw new Error("expected ok");
    expect(out.ui).toEqual({ kind: "navigate", to: "day" });
    expect(out.reply).not.toMatch(/మంద|tablet|medicine|BP/i);
  });
});

describe("a stuck గారూ never reaches the speaker", () => {
  it("is removed from a model reply", async () => {
    const a = await elder();
    const { p } = rig(() => reply("మీ అమ్మగారి పేరు నాకు తెలియదు గారూ."));
    const out = await say(a, p, "మా అమ్మ పేరు ఏమిటి?");
    if (out.status !== "ok") throw new Error("expected ok");
    expect(out.reply).not.toMatch(/గారూ/);
    expect(out.reply).toContain("మీ అమ్మగారి");
  });
});
