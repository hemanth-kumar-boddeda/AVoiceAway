import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { ChatMessage, VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { eq } from "drizzle-orm";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
const NOW = new Date("2026-11-28T02:45:00Z");
async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const cg = (await resolveSession(demo.token))!;
  const { code } = await createInvite(cg, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
}
function rig() {
  const seen: ChatMessage[][] = [];
  const providers: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
    chat: { reply: async (a) => { seen.push(a.messages); return JSON.stringify({ mode: "continue", emotion: "warm", text: "Okay." }); } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { providers, seen };
}
let n = 0;
const say = (e: Awaited<ReturnType<typeof elder>>, p: VoiceProviders, text: string) => runVoiceTurn({ actor: e, providers: p, input: { text }, idempotencyKey: `s${++n}`, now: NOW });
const flat = (m: ChatMessage[]) => m.map((x) => x.content).join("\n");
const memoryRows = async (id: string) => (await getDb().select().from(schema.elderMemories).where(eq(schema.elderMemories.elderId, id))).length;

describe("short-term conversational memory (no stored plan)", () => {
  for (const [name, told, ask] of [
    ["English", "Kiran is coming Saturday", "Who is coming Saturday?"],
    ["Telugu", "కిరణ్ శనివారం వస్తున్నాడు", "శనివారం ఎవరు వస్తున్నారు?"],
    ["Tenglish", "Kiran Saturday vastunnadu", "Saturday evaru vastunnaru?"],
  ] as const) {
    it(`${name}: the question reaches the model WITH what was just said, and nothing is saved`, async () => {
      const e = await elder();
      const { providers, seen } = rig();
      await say(e, providers, told);
      const out = await say(e, providers, ask);
      expect(out.status).toBe("ok");
      expect(seen).toHaveLength(2); // not answered by a fixed sentence
      expect(flat(seen[1])).toContain(told); // the earlier statement is in the history sent for the question
      expect(await memoryRows(e.userId)).toBe(0); // temporary context is not long-term memory
    });
  }

  it("a correction is in the history in order, so the later fact is the latest", async () => {
    const e = await elder();
    const { providers, seen } = rig();
    await say(e, providers, "Meena is coming Saturday");
    await say(e, providers, "Sorry, her name is Meera");
    await say(e, providers, "Who is coming Saturday?");
    const h = flat(seen[2]);
    expect(h.indexOf("Meena")).toBeGreaterThanOrEqual(0);
    expect(h.indexOf("Meera")).toBeGreaterThan(h.indexOf("Meena"));
  });

  it("another person's conversation is never in the history", async () => {
    const a = await elder();
    const b = await elder();
    const { providers, seen } = rig();
    await say(a, providers, "Kiran is coming Saturday");
    await say(b, providers, "Who is coming Saturday?");
    expect(flat(seen[1])).not.toContain("Kiran");
  });

  it("old talk (outside the conversation window) is not remembered", async () => {
    const e = await elder();
    const { providers, seen } = rig();
    await getDb().insert(schema.conversationTurns).values({ householdId: e.householdId, elderId: e.userId, role: "elder", text: "Kiran is coming Saturday", createdAt: new Date(Date.now() - 5 * 3_600_000) });
    await say(e, providers, "Who is coming Saturday?");
    expect(flat(seen[0])).not.toContain("Kiran");
  });
});
