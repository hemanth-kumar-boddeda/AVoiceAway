import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { encodeWav16kMono } from "@/lib/wav";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { ProviderError, type ChatProvider, type SttProvider, type TtsProvider } from "@/server/providers/types";
import { synthesizeTurn, runVoiceTurn, type VoiceProviders } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const WAV = encodeWav16kMono(new Float32Array(16_000), 16_000);

async function pairedElder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  return { demo, caregiver, elder };
}

function providers(over: Partial<{ stt: Partial<SttProvider>; chat: Partial<ChatProvider>; tts: Partial<TtsProvider> }> = {}) {
  const log = { stt: 0, chat: 0, tts: 0, chatInputs: [] as { system: string; messages: { role: string; content: string }[] }[] };
  const p: VoiceProviders = {
    stt: {
      transcribe: async () => {
        log.stt++;
        return { text: "నేను బాగున్నాను", languageCode: "te-IN", languageProbability: 0.9 };
      },
      ...over.stt,
    },
    chat: {
      reply: async (input) => {
        log.chat++;
        log.chatInputs.push(input);
        return "మంచిది అమ్మా.";
      },
      ...over.chat,
    },
    tts: {
      speak: async () => {
        log.tts++;
        return { audio: new Uint8Array([1, 2, 3]), contentType: "audio/wav" as const };
      },
      ...over.tts,
    },
  };
  return { p, log };
}

describe("runVoiceTurn", () => {
  it("transcribes, replies in the detected language, and stores both turns with timings but no audio", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "k1" });

    expect(out).toMatchObject({ status: "ok", transcript: "నేను బాగున్నాను", language: "te-IN", reply: "మంచిది అమ్మా.", replayed: false });
    expect(log).toMatchObject({ stt: 1, chat: 1 });
    const rows = await getDb().select().from(schema.conversationTurns).where(eq(schema.conversationTurns.elderId, elder.userId)).orderBy(schema.conversationTurns.createdAt);
    expect(rows.map((r) => [r.role, r.text, r.language])).toEqual([
      ["elder", "నేను బాగున్నాను", "te-IN"],
      ["assistant", "మంచిది అమ్మా.", "te-IN"],
    ]);
    expect(Object.keys(rows[1].latencyMs as object).sort()).toEqual(["llm", "stt"]);
    expect(JSON.stringify(rows)).not.toMatch(/audio/i);
  });

  it("does not label typed English as Telugu: no detected language, and the reply's script decides the spoken language", async () => {
    const { elder } = await pairedElder(); // household language is Telugu
    const { p, log } = providers({ chat: { reply: async (input) => (log.chatInputs.push(input), "Namaste. I cannot save this yet.") } });
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text: "I took my sugar tablet and now I feel dizzy." }, idempotencyKey: "en1" });
    expect(out).toMatchObject({ status: "ok", language: "en-IN", replyLanguage: "en-IN" });
    expect(log.chatInputs.at(-1)!.system).not.toMatch(/detected as Telugu/);
    expect(log.chatInputs.at(-1)!.system).toMatch(/not detected/i);
    const rows = await getDb().select().from(schema.conversationTurns).orderBy(schema.conversationTurns.createdAt);
    expect(rows.map((r) => r.language)).toEqual([null, "en-IN"]);
  });

  it("tells the model which language to answer in for a detected spoken language, without storing the directive", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers({ stt: { transcribe: async () => ({ text: "Did I take my tablet?", languageCode: "en-IN", languageProbability: 0.9 }) } });
    await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "dir1" });
    expect(log.chatInputs[0].messages.at(-1)).toEqual({ role: "user", content: "Did I take my tablet?\n\n[Reply in English.]" });
    expect((await getDb().select().from(schema.conversationTurns).where(eq(schema.conversationTurns.role, "elder")))[0].text).toBe("Did I take my tablet?");
  });

  it("detects typed Telugu or Hindi from its script", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text: "నమస్తే" }, idempotencyKey: "te-typed" });
    expect(out).toMatchObject({ status: "ok", language: "te-IN" });
    expect(log.chatInputs[0].system).toMatch(/detected as Telugu/);
  });

  it("speaks the reply in the language of its own script, even when it differs from the input language", async () => {
    const { elder } = await pairedElder();
    const spoken: string[] = [];
    const { p } = providers({ chat: { reply: async () => "నేను భద్రపరచలేను." } });
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text: "I feel dizzy" }, idempotencyKey: "mixed" });
    expect(out).toMatchObject({ status: "ok", language: "en-IN", replyLanguage: "te-IN" });
    const tts: TtsProvider = { speak: async (_t, lang) => (spoken.push(lang), { audio: new Uint8Array([1]), contentType: "audio/wav" }) };
    await synthesizeTurn({ actor: elder, tts, turnId: out.status === "ok" ? out.turnId : "" });
    expect(spoken).toEqual(["te-IN"]);
  });

  it("accepts typed text without calling speech-to-text", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text: "hello Saathi" }, idempotencyKey: "k2" });
    expect(out.status).toBe("ok");
    expect(log.stt).toBe(0);
    expect(log.chatInputs[0].messages.at(-1)).toEqual({ role: "user", content: "hello Saathi\n\n[Reply in the same language as the message above.]" });
    // The directive steers the model only: what is stored (and shown) is exactly what the person said.
    const stored = await getDb().select().from(schema.conversationTurns).where(eq(schema.conversationTurns.role, "elder"));
    expect(stored.map((r) => r.text)).toEqual(["hello Saathi"]);
  });

  it("replays a retried idempotency key without calling any provider again", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    const first = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "same" });
    const second = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "same" });
    expect(second).toMatchObject({ status: "ok", replayed: true, reply: first.status === "ok" ? first.reply : "", turnId: first.status === "ok" ? first.turnId : "" });
    expect(log).toMatchObject({ stt: 1, chat: 1 });
    const rows = await getDb().select().from(schema.conversationTurns);
    expect(rows).toHaveLength(2);
  });

  it("scopes idempotency keys to the elder: the same key in another household is a separate turn", async () => {
    const a = await pairedElder();
    const b = await pairedElder();
    const { p } = providers();
    const one = await runVoiceTurn({ actor: a.elder, providers: p, input: { text: "hi" }, idempotencyKey: "shared" });
    const two = await runVoiceTurn({ actor: b.elder, providers: p, input: { text: "hi" }, idempotencyKey: "shared" });
    expect(two).toMatchObject({ status: "ok", replayed: false });
    expect(one.status === "ok" && two.status === "ok" && one.turnId !== two.turnId).toBe(true);
  });

  it("answers silence with a fixed 'did not hear' message and calls neither Claude nor the database", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers({ stt: { transcribe: async () => ({ text: "  ", languageCode: null, languageProbability: null }) } });
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "quiet" });
    expect(out.status).toBe("no_speech");
    expect(log.chat).toBe(0);
    expect(await getDb().select().from(schema.conversationTurns)).toHaveLength(0);
  });

  it("falls back to the household language when detection is unsupported", async () => {
    const { elder } = await pairedElder();
    const { p } = providers({ stt: { transcribe: async () => ({ text: "வணக்கம்", languageCode: "ta-IN", languageProbability: 0.8 }) } });
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "ta" });
    expect(out).toMatchObject({ status: "ok", language: "te-IN" });
  });

  it("gives Claude the last 8 stored messages as context, oldest first, and the language-aware system prompt", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    for (let i = 1; i <= 6; i++) await runVoiceTurn({ actor: elder, providers: p, input: { text: `message ${i}` }, idempotencyKey: `c${i}` });
    await runVoiceTurn({ actor: elder, providers: p, input: { text: "latest" }, idempotencyKey: "c7" });
    const input = log.chatInputs.at(-1)!;
    expect(input.messages).toHaveLength(9); // 8 history + current
    expect(input.messages.at(-1)).toEqual({ role: "user", content: "latest\n\n[Reply in the same language as the message above.]" });
    expect(input.messages[0]).toEqual({ role: "user", content: "message 3" });
    expect(input.system).toContain("Lakshmi");
  });

  it("does not store anything when a provider fails, so a retry with the same key can succeed", async () => {
    const { elder } = await pairedElder();
    const failing = providers({ chat: { reply: async () => { throw new ProviderError("anthropic", "unavailable", "down"); } } });
    await expect(runVoiceTurn({ actor: elder, providers: failing.p, input: { text: "hi" }, idempotencyKey: "retry" })).rejects.toMatchObject({ kind: "unavailable" });
    expect(await getDb().select().from(schema.conversationTurns)).toHaveLength(0);
    const ok = providers();
    expect(await runVoiceTurn({ actor: elder, providers: ok.p, input: { text: "hi" }, idempotencyKey: "retry" })).toMatchObject({ status: "ok", replayed: false });
  });

  it("is available to elders only", async () => {
    const { caregiver } = await pairedElder();
    await expect(runVoiceTurn({ actor: caregiver, providers: providers().p, input: { text: "hi" }, idempotencyKey: "x" })).rejects.toMatchObject({ status: 403 });
  });

  it("stops at the per-household hourly turn limit", async () => {
    const { elder } = await pairedElder();
    const { p } = providers();
    const results = [];
    for (let i = 0; i < 4; i++) {
      results.push(await runVoiceTurn({ actor: elder, providers: p, input: { text: "hi" }, idempotencyKey: `r${i}`, limits: { perHouseholdPerHour: 3, globalPerDay: 100 } }).catch((e) => e));
    }
    expect(results.slice(0, 3).every((r) => r.status === "ok")).toBe(true);
    expect(results[3]).toMatchObject({ status: 429, code: "rate_limited" });
  });

  it("does not spend the limit on replays of an already-stored turn", async () => {
    const { elder } = await pairedElder();
    const { p } = providers();
    const limits = { perHouseholdPerHour: 1, globalPerDay: 100 };
    await runVoiceTurn({ actor: elder, providers: p, input: { text: "hi" }, idempotencyKey: "once", limits });
    await expect(runVoiceTurn({ actor: elder, providers: p, input: { text: "hi" }, idempotencyKey: "once", limits })).resolves.toMatchObject({ replayed: true });
  });
});

describe("synthesizeTurn", () => {
  it("speaks the stored assistant reply in its stored language", async () => {
    const { elder } = await pairedElder();
    const { p } = providers();
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "s1" });
    const spoken: { text: string; lang: string }[] = [];
    const tts: TtsProvider = { speak: async (text, lang) => (spoken.push({ text, lang }), { audio: new Uint8Array([9]), contentType: "audio/wav" }) };
    const audio = await synthesizeTurn({ actor: elder, tts, turnId: out.status === "ok" ? out.turnId : "" });
    expect(spoken).toEqual([{ text: "మంచిది అమ్మా.", lang: "te-IN" }]);
    expect(audio.contentType).toBe("audio/wav");
  });

  it("does not reveal or speak another household's turn", async () => {
    const a = await pairedElder();
    const b = await pairedElder();
    const { p } = providers();
    const out = await runVoiceTurn({ actor: a.elder, providers: p, input: { text: "hi" }, idempotencyKey: "own" });
    const tts: TtsProvider = { speak: async () => ({ audio: new Uint8Array([9]), contentType: "audio/wav" }) };
    await expect(synthesizeTurn({ actor: b.elder, tts, turnId: out.status === "ok" ? out.turnId : "" })).rejects.toMatchObject({ status: 404 });
  });

  it("rejects ids that are not UUIDs as not found", async () => {
    const { elder } = await pairedElder();
    const tts: TtsProvider = { speak: async () => ({ audio: new Uint8Array(), contentType: "audio/wav" }) };
    await expect(synthesizeTurn({ actor: elder, tts, turnId: "not-a-uuid" })).rejects.toMatchObject({ status: 404 });
  });
});
