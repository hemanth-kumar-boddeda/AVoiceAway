import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { deleteMemory, listMemories, memoryConsentActive } from "@/server/care/memory";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
const NOW = new Date("2026-11-28T02:45:00Z");

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
}
const proposal = (kind: string, label: string, value: string) => JSON.stringify({ op: "remember", kind, label, value });
const chatReply = JSON.stringify({ mode: "continue", emotion: "warm", text: "Lovely." });

/** A chat provider that records every call: the first queued answers are for memory extraction, the rest for ordinary chat. */
function rig(answers: string[] = []) {
  const calls: { system: string; user: string }[] = [];
  let i = 0;
  const providers: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
    chat: { reply: async (a) => { calls.push({ system: a.system, user: a.messages.at(-1)!.content }); return answers[Math.min(i++, answers.length - 1)] ?? chatReply; } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { providers, calls };
}
let n = 0;
const say = (e: Awaited<ReturnType<typeof elder>>, p: VoiceProviders, text: string) => runVoiceTurn({ actor: e, providers: p, input: { text }, idempotencyKey: `m${++n}`, now: NOW });

describe("consent-based memory", () => {
  it("stores nothing until the elder says yes, then keeps only the confirmed item and records consent", async () => {
    const e = await elder();
    const { providers } = rig([proposal("family", "daughter", "Priya")]);
    const asked = await say(e, providers, "remember that my daughter is Priya");
    expect(asked).toMatchObject({ status: "ok", care: { kind: "confirmation_needed" } });
    expect(await listMemories(getDb(), e.userId)).toHaveLength(0);
    expect(await memoryConsentActive(getDb(), e.userId)).toBe(false);
    const done = await say(e, providers, "yes");
    expect(done).toMatchObject({ status: "ok", care: { kind: "recorded" } });
    expect(await listMemories(getDb(), e.userId)).toEqual([expect.objectContaining({ kind: "family", label: "daughter", value: "Priya" })]);
    expect(await memoryConsentActive(getDb(), e.userId)).toBe(true);
  });

  it("a no keeps nothing; a conversation that moves on keeps nothing", async () => {
    const e = await elder();
    const { providers } = rig([proposal("family", "son", "Ravi")]);
    await say(e, providers, "remember that my son is Ravi");
    await say(e, providers, "no");
    expect(await listMemories(getDb(), e.userId)).toHaveLength(0);
    await say(e, providers, "remember that my son is Ravi");
    await say(e, providers, "how is the weather today");
    await say(e, providers, "yes");
    expect(await listMemories(getDb(), e.userId)).toHaveLength(0);
  });

  it("refuses health details without asking the model, and the stored events never carry the words", async () => {
    const e = await elder();
    const { providers, calls } = rig([proposal("routine", "tablet", "BP tablet")]);
    const out = await say(e, providers, "remember that I take my BP tablet at 8");
    expect(out).toMatchObject({ status: "ok", care: { kind: "ignored", detail: { reason: "memory_health_refused" } } });
    expect(calls).toHaveLength(0);
    expect(await getDb().select().from(schema.pendingCareActions)).toHaveLength(0);
  });

  it("rejects a model proposal that is not in the person's own words", async () => {
    const e = await elder();
    const { providers } = rig([proposal("family", "daughter", "Lakshmi")]);
    const out = await say(e, providers, "remember that my daughter is Priya");
    expect(out).toMatchObject({ status: "ok", care: { kind: "clarify", detail: { reason: "memory_unclear" } } });
    expect(await getDb().select().from(schema.pendingCareActions)).toHaveLength(0);
  });

  it("lists, corrects, and forgets one item by voice", async () => {
    const e = await elder();
    const { providers } = rig([proposal("family", "daughter", "Priya"), proposal("family", "daughter", "Priyanka")]);
    await say(e, providers, "remember that my daughter is Priya");
    await say(e, providers, "yes");
    const listed = await say(e, providers, "what do you remember about me");
    expect(listed.status === "ok" && listed.reply).toContain("Priya");
    await say(e, providers, "remember that my daughter is Priyanka");
    await say(e, providers, "yes");
    expect(await listMemories(getDb(), e.userId)).toEqual([expect.objectContaining({ label: "daughter", value: "Priyanka" })]);
    const ask = await say(e, providers, "forget my daughter");
    expect(ask).toMatchObject({ care: { kind: "confirmation_needed" } });
    await say(e, providers, "yes");
    expect(await listMemories(getDb(), e.userId)).toHaveLength(0);
  });

  it("forget everything deletes all items and withdraws the consent", async () => {
    const e = await elder();
    const { providers } = rig([proposal("family", "daughter", "Priya"), proposal("visit", "Ravi visit", "Ravi is coming on Sunday")]);
    await say(e, providers, "remember that my daughter is Priya");
    await say(e, providers, "yes");
    await say(e, providers, "remember that Ravi is coming on Sunday");
    await say(e, providers, "yes");
    expect(await listMemories(getDb(), e.userId)).toHaveLength(2);
    await say(e, providers, "forget everything");
    await say(e, providers, "yes");
    expect(await listMemories(getDb(), e.userId)).toHaveLength(0);
    expect(await memoryConsentActive(getDb(), e.userId)).toBe(false);
    const events = (await getDb().select().from(schema.careEvents)).filter((r) => r.type.startsWith("memory."));
    expect(events.map((r) => r.type)).toEqual(expect.arrayContaining(["memory.saved", "memory.deleted"]));
    expect(JSON.stringify(events)).not.toMatch(/Priya|Ravi|Sunday/);
  });

  it("the conversation model sees memories only while consent is active", async () => {
    const e = await elder();
    const { providers, calls } = rig([proposal("family", "daughter", "Priya"), chatReply]);
    await say(e, providers, "remember that my daughter is Priya");
    await say(e, providers, "yes");
    await say(e, providers, "good morning");
    expect(calls.at(-1)!.system).toContain("daughter: Priya");
    await say(e, providers, "forget everything");
    await say(e, providers, "yes");
    await say(e, providers, "good evening");
    expect(calls.at(-1)!.system).not.toContain("Priya");
  });

  it("deleteMemory only removes the elder's own item", async () => {
    const a = await elder();
    const b = await elder();
    const { providers } = rig([proposal("family", "son", "Ravi")]);
    await say(a, providers, "remember that my son is Ravi");
    await say(a, providers, "yes");
    const [item] = await listMemories(getDb(), a.userId);
    expect(await deleteMemory(getDb(), b.householdId, b.userId, item.id)).toBe(false);
    expect(await deleteMemory(getDb(), a.householdId, a.userId, item.id)).toBe(true);
    expect(await getDb().select().from(schema.elderMemories).where(eq(schema.elderMemories.elderId, a.userId))).toHaveLength(0);
  });
});
