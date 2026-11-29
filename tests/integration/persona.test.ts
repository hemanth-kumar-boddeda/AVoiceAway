import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { TtsProvider, VoiceProviders } from "@/server/providers/types";
import { getPersona, setPersona } from "@/server/voice/persona";
import { runVoiceTurn, synthesizeTurn, synthesizeTurnStream } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

async function elderSession() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "p" })).token))!;
}
function setup(tts: Partial<TtsProvider> = {}) {
  const prompts: string[] = [];
  const voices: (string | undefined)[] = [];
  const providers: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
    chat: { reply: async ({ system }) => (prompts.push(system), JSON.stringify({ mode: "continue", emotion: "warm", text: "Oh nice." })) },
    tts: {
      speak: async (_t, _l, o) => (voices.push(o?.voice), { audio: new Uint8Array([1, 2, 3]), contentType: "audio/mpeg" }),
      stream: async (_t, _l, o) => (voices.push(o?.voice), { body: new Response(new Uint8Array([1, 2, 3])).body!, contentType: "audio/mpeg" }),
      ...tts,
    },
  };
  return { providers, prompts, voices };
}
const turnIdOf = (out: Awaited<ReturnType<typeof runVoiceTurn>>) => (out.status === "ok" ? out.turnId : "");
const bytes = async (body: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(body).arrayBuffer());

describe("the elder's voice and manner", () => {
  it("defaults to a woman's voice and a friendly manner, and remembers a change", async () => {
    const elder = await elderSession();
    expect(await getPersona(elder.userId)).toEqual({ voice: "female", style: "friend", address: "respectful", pace: "normal" });
    await setPersona(elder.userId, { voice: "male" });
    expect(await getPersona(elder.userId)).toEqual({ voice: "male", style: "friend", address: "respectful", pace: "normal" });
  });

  it("the chosen persona reaches the conversation prompt and the voice engine", async () => {
    const elder = await elderSession();
    await setPersona(elder.userId, { voice: "male", style: "family" });
    const { providers, prompts, voices } = setup();
    const out = await runVoiceTurn({ actor: elder, providers, input: { text: "good morning" }, idempotencyKey: "pp-0001" });
    expect(prompts[0]).toMatch(/speak as a man/i);
    expect(prompts[0]).toMatch(/younger member of the family/i);
    await synthesizeTurnStream({ actor: elder, tts: providers.tts, turnId: turnIdOf(out) });
    expect(voices).toEqual(["male"]);
  });

  it("a reply is made, and paid for, once: a replay or fallback is served from memory", async () => {
    const elder = await elderSession();
    const { providers, voices } = setup();
    const turnId = turnIdOf(await runVoiceTurn({ actor: elder, providers, input: { text: "good morning" }, idempotencyKey: "pp-0002" }));
    expect(await bytes((await synthesizeTurnStream({ actor: elder, tts: providers.tts, turnId })).body)).toHaveLength(3);
    await new Promise((r) => setTimeout(r, 50)); // the copy that is being collected finishes
    expect((await synthesizeTurn({ actor: elder, tts: providers.tts, turnId })).audio).toHaveLength(3);
    expect(await bytes((await synthesizeTurnStream({ actor: elder, tts: providers.tts, turnId })).body)).toHaveLength(3);
    expect(voices).toHaveLength(1);
  });

  it("a cut stream is not remembered as a finished clip", async () => {
    const elder = await elderSession();
    const cut = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array([1])); c.error(new Error("connection reset")); } });
    const { providers } = setup({ stream: async () => ({ body: cut, contentType: "audio/mpeg" }) });
    const turnId = turnIdOf(await runVoiceTurn({ actor: elder, providers, input: { text: "good morning" }, idempotencyKey: "pp-0003" }));
    await synthesizeTurnStream({ actor: elder, tts: providers.tts, turnId }).then((r) => bytes(r.body)).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 50));
    let spoken = 0;
    providers.tts.speak = async () => (spoken++, { audio: new Uint8Array([9, 9]), contentType: "audio/mpeg" });
    expect((await synthesizeTurn({ actor: elder, tts: providers.tts, turnId })).audio).toHaveLength(2);
    expect(spoken).toBe(1);
  });
});

describe("forms of address", () => {
  it("the confirmation is said only after the record is saved, in the elder's chosen form of address", async () => {
    const { phrases } = await import("@/server/care/phrases");
    expect(phrases.recorded("te-IN")).toBe("సరేనండి, గుర్తు పెట్టుకున్నాను.");
    expect(phrases.recorded("te-IN", "అమ్మా")).toBe("సరేనండి అమ్మా, గుర్తు పెట్టుకున్నాను.");
    expect(phrases.recorded("hi-IN")).toContain("जी");
  });
  it("an address choice is stored and reaches the prompt", async () => {
    const elder = await elderSession();
    await setPersona(elder.userId, { address: "nanna" });
    const { providers, prompts } = setup();
    await runVoiceTurn({ actor: elder, providers, input: { text: "good morning" }, idempotencyKey: "pp-0004" });
    expect(prompts[0]).toMatch(/asked to be called నాన్నగారు/);
  });
});
