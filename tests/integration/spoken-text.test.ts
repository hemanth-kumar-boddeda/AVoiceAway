import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/voice/turn/route";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { URGENT_REPLIES } from "@/server/voice/urgent";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// A streaming voice client sends a transcript, not audio ({ text, spoken: true }). It must get every check audio gets.
const GARBLED = "నాకు చాకీలో చాలా నొప్పిగా ఉంది"; // "ఛాతీ" (chest) misheard, as in the live run
const T0 = new Date("2026-12-08T04:00:00Z");

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const cg = (await resolveSession(demo.token))!;
  const { code } = await createInvite(cg, "elder");
  const e = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await setConsent(e, true);
  return e;
}
const down: VoiceProviders = {
  stt: { transcribe: async () => { throw new Error("must not be called"); } },
  chat: { reply: async () => { throw new Error("model is down"); } },
  tts: { speak: async () => { throw new Error("no voice"); } },
};
const alerts = () => getDb().select().from(schema.alerts);
const say = (actor: Awaited<ReturnType<typeof elder>>, text: string, key: string, spoken = true, limits?: Parameters<typeof runVoiceTurn>[0]["limits"]) =>
  runVoiceTurn({ actor, providers: down, input: { text, spoken }, idempotencyKey: key, now: T0, limits });

describe("a spoken transcript sent as text", () => {
  it("raises one uncertain alert for a garbled emergency with the model down, even past the usage limit", async () => {
    const e = await elder();
    const out = await say(e, GARBLED, "spk-0001", true, { perHouseholdPerHour: 0, globalPerDay: 0 });
    expect(out).toMatchObject({ status: "ok", guidance: "fixed", reply: URGENT_REPLIES["te-IN"], alert: { familyAlerted: true } });
    expect(await alerts()).toMatchObject([{ source: "spoken", urgentKind: "chest", uncertain: true }]);
  });

  it("does not duplicate the alert when the request is retried, in parallel, or the cry is repeated", async () => {
    const e = await elder();
    const both = await Promise.allSettled([say(e, GARBLED, "spk-0002"), say(e, GARBLED, "spk-0002")]);
    expect(both.some((r) => r.status === "fulfilled")).toBe(true);
    await say(e, GARBLED, "spk-0002");
    await say(e, GARBLED, "spk-0003");
    expect(await alerts()).toHaveLength(1);
  });

  it("leaves typed text as it was: no suspected-emergency alert", async () => {
    const e = await elder();
    await expect(say(e, GARBLED, "spk-0004", false)).rejects.toThrow("model is down");
    expect(await alerts()).toHaveLength(0);
  });
});

describe("POST /api/voice/turn for a spoken transcript", () => {
  const post = (cookie: string, body: object, key = "route-0001") =>
    POST(new NextRequest("http://localhost:3000/api/voice/turn", { method: "POST", headers: { cookie, "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify(body) }), {});
  const noKeys = () => ["SARVAM_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY", "TWILIO_ACCOUNT_SID", "LLM_PROVIDER"].forEach((k) => vi.stubEnv(k, ""));

  it("needs an elder session, answers a suspected emergency with no AI key, and returns speech-ready words", async () => {
    noKeys();
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
    const { code } = await createInvite((await resolveSession(demo.token))!, "elder");
    const phone = await redeemInvite({ code, deviceLabel: "phone" });

    expect((await post("", { text: GARBLED, spoken: true })).status).toBe(401);
    expect((await post(`avoiceaway_session=${demo.token}`, { text: GARBLED, spoken: true })).status).toBe(403);

    const res = await post(`avoiceaway_session_elder=${phone.token}`, { text: GARBLED, spoken: true });
    const out = await res.json();
    expect(res.status).toBe(200);
    expect(out.guidance).toBe("fixed");
    expect(out.reply).toContain("112");
    expect(out.speech).toContain("ఒకటి ఒకటి రెండు");
    expect(out.speech).not.toContain("112");
  });

  it("gives up on a stalled model within its limit and writes nothing", async () => {
    noKeys();
    vi.stubEnv("GEMINI_API_KEY", "test-only");
    vi.stubEnv("SPOKEN_MODEL_TIMEOUT_MS", "300");
    vi.stubGlobal("fetch", (_: unknown, init: RequestInit) => new Promise((_ok, no) => init.signal!.addEventListener("abort", () => no(init.signal!.reason))));
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
    const { code } = await createInvite((await resolveSession(demo.token))!, "elder");
    const phone = await redeemInvite({ code, deviceLabel: "phone" });
    await setConsent((await resolveSession(phone.token))!, true);
    const before = (await getDb().select().from(schema.conversationTurns)).length;

    const started = Date.now();
    const res = await post(`avoiceaway_session_elder=${phone.token}`, { text: "ఈ రోజు బాగున్నాను", spoken: true }, "route-slow-01");
    vi.unstubAllGlobals();
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(await getDb().select().from(schema.conversationTurns)).toHaveLength(before);
  });
  it("a turn cut by the time limit can be retried with the same key: one reply stored, never two, and an emergency does not call the model", async () => {
    const e = await elder();
    const slow = new AbortController();
    const hung: VoiceProviders = { ...down, chat: { reply: async ({ signal }) => { slow.abort(); signal?.throwIfAborted(); throw new Error("unreachable"); } } };
    const ok: VoiceProviders = { ...down, chat: { reply: async () => '{"mode":"continue","emotion":"warm","text":"Lovely, tell me more."}' } };
    const count = async () => (await getDb().select().from(schema.conversationTurns)).filter((t) => t.role === "assistant").length;
    const before = await count();
    await expect(runVoiceTurn({ actor: e, providers: hung, input: { text: "I feel happy today", spoken: true }, idempotencyKey: "retry-0001", now: T0, signal: slow.signal })).rejects.toThrow();
    expect(await count()).toBe(before);
    const first = await runVoiceTurn({ actor: e, providers: ok, input: { text: "I feel happy today", spoken: true }, idempotencyKey: "retry-0001", now: T0 });
    const again = await runVoiceTurn({ actor: e, providers: ok, input: { text: "I feel happy today", spoken: true }, idempotencyKey: "retry-0001", now: T0 });
    expect(first.status).toBe("ok");
    expect(again.status).toBe("ok");
    expect(await count()).toBe(before + 1);
    // Emergency: fixed words and no model call (the model here throws if touched), so the time limit never delays it.
    const expired = AbortSignal.timeout(12_000);
    const urgent = await runVoiceTurn({ actor: e, providers: down, input: { text: "I have chest pain and cannot breathe", spoken: true }, idempotencyKey: "retry-0002", now: T0, signal: expired });
    expect(urgent.status).toBe("ok");
    expect(urgent.status === "ok" && urgent.reply).toContain("112");
  });
  it("writes nothing and confirms nothing when the time limit runs out after the model answered", async () => {
    const e = await elder();
    const limit = new AbortController();
    const late: VoiceProviders = { ...down, chat: { reply: async () => { limit.abort(); return '{"mode":"continue","emotion":"warm","text":"Ok, I have noted that."}'; } } };
    const before = (await getDb().select().from(schema.conversationTurns)).length;
    await expect(runVoiceTurn({ actor: e, providers: late, input: { text: "I feel happy today", spoken: true }, idempotencyKey: "late-0001", now: T0, signal: limit.signal })).rejects.toThrow();
    expect(await getDb().select().from(schema.conversationTurns)).toHaveLength(before);
  });
});
