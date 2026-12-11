import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { encodeWav16kMono } from "@/lib/wav";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { ProviderError, type ChatProvider, type SttProvider, type TtsProvider } from "@/server/providers/types";
import { synthesizeTurn, synthesizeTurnStream, runVoiceTurn, type VoiceProviders } from "@/server/voice/turn";
import { urgentReply } from "@/server/voice/urgent";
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
    expect(Object.keys(rows[1].latencyMs as object).sort()).toEqual(["checkMs", "llm", "llm1Ms", "llmCalls", "llmMaxMs", "prepMs", "stt", "totalMs"]);
    expect(JSON.stringify(rows)).not.toMatch(/audio/i);
  });

  it("recognises typed English as English (never as the household's Telugu), and the reply's script decides the spoken language", async () => {
    const { elder } = await pairedElder(); // household language is Telugu
    const { p, log } = providers();
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text: "I took my sugar tablet and now I feel dizzy." }, idempotencyKey: "en1" });
    expect(out).toMatchObject({ status: "ok", language: "en-IN", replyLanguage: "te-IN" });
    const last = log.chatInputs[0];
    expect(last.system).toMatch(/Reply in English/);
    expect(last.messages.at(-1)!.content).toContain("[Reply in English.]");
    const rows = await getDb().select().from(schema.conversationTurns).orderBy(schema.conversationTurns.createdAt);
    expect(rows[0].language).toBe("en-IN");
  });

  it("leaves typed romanized Telugu as not detected instead of guessing", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    await runVoiceTurn({ actor: elder, providers: p, input: { text: "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi" }, idempotencyKey: "tenglish-typed" });
    expect(log.chatInputs[0].system).toMatch(/Reply in the language of their message/);
    const rows = await getDb().select().from(schema.conversationTurns).orderBy(schema.conversationTurns.createdAt);
    expect(rows[0].language).toBeNull();
  });

  it("gives the model the name only on the first turn of a conversation", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    await runVoiceTurn({ actor: elder, providers: p, input: { text: "good morning to you" }, idempotencyKey: "name-1" });
    await runVoiceTurn({ actor: elder, providers: p, input: { text: "I had my tea already today" }, idempotencyKey: "name-2" });
    expect(log.chatInputs[0].system).toContain("Lakshmi");
    expect(log.chatInputs[1].system).not.toContain("Lakshmi");
    expect(log.chatInputs[1].system).toMatch(/do not address them by name/i);
  });

  it("allows at most one question in a model reply", async () => {
    const { elder } = await pairedElder();
    const { p } = providers({ chat: { reply: async () => "అయ్యో, తలనొప్పిగా ఉందా? ఎంత సేపటి నుంచి అలా ఉంది? ఏమైనా తిన్నారా?" } });
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text: "నాకు కొంచెం తలనొప్పిగా ఉంది" }, idempotencyKey: "one-q" });
    expect(out.status === "ok" && out.reply).toBe("అయ్యో, తలనొప్పిగా ఉందా?");
    const stored = await getDb().select().from(schema.conversationTurns).where(eq(schema.conversationTurns.role, "assistant"));
    expect(stored[0].text).toBe("అయ్యో, తలనొప్పిగా ఉందా?");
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
    expect(log.chatInputs[0].system).toMatch(/Reply in Telugu/);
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
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text: "hello AVoiceAway" }, idempotencyKey: "k2" });
    expect(out.status).toBe("ok");
    expect(log.stt).toBe(0);
    expect(log.chatInputs[0].messages.at(-1)).toEqual({ role: "user", content: "hello AVoiceAway\n\n[Reply in the same language as the message above.]" });
    // The directive steers the model only: what is stored (and shown) is exactly what the person said.
    const stored = await getDb().select().from(schema.conversationTurns).where(eq(schema.conversationTurns.role, "elder"));
    expect(stored.map((r) => r.text)).toEqual(["hello AVoiceAway"]);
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

  it("gives the model the last 12 stored messages as context, oldest first, and the language-aware system prompt", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    for (let i = 1; i <= 8; i++) await runVoiceTurn({ actor: elder, providers: p, input: { text: `message ${i}` }, idempotencyKey: `c${i}` });
    await runVoiceTurn({ actor: elder, providers: p, input: { text: "latest" }, idempotencyKey: "c9" });
    const input = log.chatInputs.at(-1)!;
    expect(input.messages).toHaveLength(13); // 12 history + current
    expect(input.messages.at(-1)).toEqual({ role: "user", content: "latest\n\n[Reply in the same language as the message above.]" });
    expect(input.messages[0]).toEqual({ role: "user", content: "message 3" });
    expect(input.system).not.toContain("Lakshmi"); // later turn: the name is withheld
  });

  it("does not carry chat over after three quiet hours: older turns are left out", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    const old = new Date(Date.now() - 4 * 3_600_000);
    await getDb().insert(schema.conversationTurns).values([
      { householdId: elder.householdId, elderId: elder.userId, role: "elder", text: "yesterday's chat", language: "en-IN", idempotencyKey: "old-1", createdAt: old },
      { householdId: elder.householdId, elderId: elder.userId, role: "assistant", text: "yesterday's reply", language: "en-IN", idempotencyKey: "old-1", createdAt: new Date(old.getTime() + 1) },
    ]);
    await runVoiceTurn({ actor: elder, providers: p, input: { text: "good morning" }, idempotencyKey: "fresh-1" });
    expect(log.chatInputs[0].messages.map((m) => m.content.split("\n")[0])).toEqual(["good morning"]);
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

describe("urgent guidance (safety net in front of the model)", () => {
  it("answers an explicit chest-pain message with the fixed 112 guidance and never calls the model", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text: "my chest hurts a lot and I am scared" }, idempotencyKey: "urgent-1" });
    expect(out).toMatchObject({ status: "ok", reply: urgentReply("en-IN"), replyLanguage: "en-IN", replayed: false });
    expect(log.chat).toBe(0);
    const rows = await getDb().select().from(schema.conversationTurns).orderBy(schema.conversationTurns.createdAt);
    expect(rows.map((r) => r.role)).toEqual(["elder", "assistant"]);
  });

  it("records an auditable event with ids and the kind only, never the words", async () => {
    const { elder } = await pairedElder();
    await runVoiceTurn({ actor: elder, providers: providers().p, input: { text: "I can't breathe properly" }, idempotencyKey: "urgent-2" });
    const events = await getDb().select().from(schema.careEvents).where(eq(schema.careEvents.type, "voice.urgent_guidance"));
    expect(events).toHaveLength(1);
    expect(Object.keys(events[0].payload as object).sort()).toEqual(["kind", "language", "turnId"]);
    expect(events[0].payload).toMatchObject({ kind: "breathing" });
    expect(JSON.stringify(events[0].payload)).not.toMatch(/breathe/);
  });

  it("works for spoken Telugu, answers in Telugu, and needs no model or text-to-speech provider failure to be safe", async () => {
    const { elder } = await pairedElder();
    const { p, log } = providers({ stt: { transcribe: async () => ({ text: "నాకు కొంచెం చెస్ట్ లో పెయిన్ గా ఉంది.", languageCode: "te-IN", languageProbability: 0.9 }) }, chat: { reply: async () => { throw new ProviderError("gemini", "unavailable", "down"); } } });
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "urgent-3" });
    expect(out).toMatchObject({ status: "ok", language: "te-IN", replyLanguage: "te-IN", reply: urgentReply("te-IN") });
    expect(out.status === "ok" && Object.keys(out.latencyMs)).toEqual(["stt", "dbMs", "totalMs"]);
    expect(log.chat).toBe(0);
  });

  it("is not blocked by rate limits, which would otherwise stop a normal message", async () => {
    const { elder } = await pairedElder();
    const { p } = providers();
    const exhausted = { perHouseholdPerHour: 0, globalPerDay: 0 };
    await expect(runVoiceTurn({ actor: elder, providers: p, input: { text: "I have a mild headache" }, idempotencyKey: "limited-1", limits: exhausted })).rejects.toMatchObject({ status: 429 });
    await expect(runVoiceTurn({ actor: elder, providers: p, input: { text: "I have chest pain" }, idempotencyKey: "limited-2", limits: exhausted })).resolves.toMatchObject({ status: "ok", reply: urgentReply("en-IN") });
  });

  it("answers a typed emergency even when the model provider is down", async () => {
    const { elder } = await pairedElder();
    const down = providers({ chat: { reply: async () => { throw new ProviderError("gemini", "unavailable", "down"); } } });
    await expect(runVoiceTurn({ actor: elder, providers: down.p, input: { text: "my chest hurts a lot" }, idempotencyKey: "down-1" })).resolves.toMatchObject({ status: "ok", reply: urgentReply("en-IN") });
    expect(down.log.chat).toBe(0);
  });

  describe("spoken emergencies when voice requests are rate-limited", () => {
    const exhausted = { perHouseholdPerHour: 0, globalPerDay: 0 };
    const speaking = (text: string) => {
      const heard = { count: 0 };
      const made = providers({ stt: { transcribe: async () => (heard.count++, { text, languageCode: "en-IN", languageProbability: 0.9 }) } });
      return { p: made.p, log: { get stt() { return heard.count; }, get chat() { return made.log.chat; } } };
    };

    it("still hears the person and gives the 112 guidance, using a small separate emergency allowance", async () => {
      const { elder } = await pairedElder();
      const { p, log } = speaking("I can't breathe properly");
      const out = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "rl-1", limits: exhausted });
      expect(out).toMatchObject({ status: "ok", reply: urgentReply("en-IN") });
      expect(log.stt).toBe(1);
      expect(log.chat).toBe(0);
    });

    it("refuses an ordinary rate-limited message after listening, with a message that points to the Call 112 button, and stores nothing", async () => {
      const { elder } = await pairedElder();
      const { p, log } = speaking("I have a mild headache");
      const err = await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "rl-2", limits: exhausted }).catch((e) => e);
      expect(err).toMatchObject({ status: 429, code: "rate_limited" });
      expect(err.message).toMatch(/Call 112/);
      expect(log.chat).toBe(0);
      expect(await getDb().select().from(schema.conversationTurns)).toHaveLength(0);
    });

    it("caps the emergency allowance itself so it cannot be used to run up speech-recognition cost", async () => {
      const { elder } = await pairedElder();
      const { p, log } = speaking("I can't breathe properly");
      const limits = { ...exhausted, urgentSttPerHour: 1 };
      await runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "rl-3", limits });
      await expect(runVoiceTurn({ actor: elder, providers: p, input: { wav: WAV }, idempotencyKey: "rl-4", limits })).rejects.toMatchObject({ status: 429 });
      expect(log.stt).toBe(1);
    });
  });

  it("replays a retried urgent message without writing twice", async () => {
    const { elder } = await pairedElder();
    const { p } = providers();
    await runVoiceTurn({ actor: elder, providers: p, input: { text: "chest pain" }, idempotencyKey: "urgent-4" });
    const again = await runVoiceTurn({ actor: elder, providers: p, input: { text: "chest pain" }, idempotencyKey: "urgent-4" });
    expect(again).toMatchObject({ status: "ok", replayed: true });
    expect(await getDb().select().from(schema.careEvents).where(eq(schema.careEvents.type, "voice.urgent_guidance"))).toHaveLength(1);
  });

  it.each(["I have no chest pain today", "what if I get chest pain someday", "my neighbour had chest pain yesterday", "I have a headache"])("hands non-urgent text to the model: %s", async (text) => {
    const { elder } = await pairedElder();
    const { p, log } = providers();
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text }, idempotencyKey: `normal-${text.length}` });
    expect(log.chat).toBeGreaterThanOrEqual(1); // a narrow second call may follow when the words suggest a wellness note
    expect(out.status === "ok" && out.reply).not.toBe(urgentReply("en-IN"));
  });
});

describe("synthesizeTurnStream", () => {
  const streamingTts = (spoken: { text: string; lang: string }[]): TtsProvider => ({
    speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/wav" }),
    stream: async (text, lang) => (spoken.push({ text, lang }), { body: new Response("mp3-bytes").body!, contentType: "audio/mpeg" }),
  });

  it("streams the stored reply in the language of its own script", async () => {
    const { elder } = await pairedElder();
    const out = await runVoiceTurn({ actor: elder, providers: providers({ chat: { reply: async () => "అయ్యో, తలనొప్పిగా ఉందా?" } }).p, input: { text: "I have a headache" }, idempotencyKey: "st-1" });
    const spoken: { text: string; lang: string }[] = [];
    const res = await synthesizeTurnStream({ actor: elder, tts: streamingTts(spoken), turnId: out.status === "ok" ? out.turnId : "" });
    expect(spoken).toEqual([{ text: "అయ్యో, తలనొప్పిగా ఉందా?", lang: "te-IN" }]);
    expect(res.contentType).toBe("audio/mpeg");
    expect(await new Response(res.body).text()).toBe("mp3-bytes");
  });

  it("does not stream another household's reply", async () => {
    const a = await pairedElder();
    const b = await pairedElder();
    const out = await runVoiceTurn({ actor: a.elder, providers: providers().p, input: { text: "hi" }, idempotencyKey: "st-2" });
    await expect(synthesizeTurnStream({ actor: b.elder, tts: streamingTts([]), turnId: out.status === "ok" ? out.turnId : "" })).rejects.toMatchObject({ status: 404 });
  });

  it("falls back to whole-file audio when the provider cannot stream", async () => {
    const { elder } = await pairedElder();
    const out = await runVoiceTurn({ actor: elder, providers: providers().p, input: { text: "hi" }, idempotencyKey: "st-3" });
    const tts: TtsProvider = { speak: async () => ({ audio: new Uint8Array([7, 8]), contentType: "audio/wav" }) };
    const res = await synthesizeTurnStream({ actor: elder, tts, turnId: out.status === "ok" ? out.turnId : "" });
    expect(res.contentType).toBe("audio/wav");
    expect(new Uint8Array(await new Response(res.body).arrayBuffer())).toEqual(new Uint8Array([7, 8]));
  });
});
