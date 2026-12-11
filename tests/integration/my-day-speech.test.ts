import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { myDayAsk } from "@/server/care/my-day-speech";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
// 02:45 UTC = 08:15 in Asia/Kolkata: the 08:00 dose is past, 08:30 and 20:30 are not.
const NOW = new Date("2026-11-28T02:45:00Z");

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
}
function rig(answers: string[] = []) {
  let calls = 0;
  const providers: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
    chat: { reply: async () => { calls++; return answers.shift() ?? JSON.stringify({ mode: "continue", emotion: "warm", text: "Okay." }); } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { providers, calls: () => calls };
}
let n = 0;
const say = (e: Awaited<ReturnType<typeof elder>>, p: VoiceProviders, text: string) => runVoiceTurn({ actor: e, providers: p, input: { text }, idempotencyKey: `d${++n}`, now: NOW });

describe("My Day by natural speech", () => {
  it("answers today's schedule from the records with no model call, in English, Telugu and Hindi", async () => {
    const e = await elder();
    const { providers, calls } = rig();
    const en = await say(e, providers, "what medicines do I have today");
    expect(en).toMatchObject({ status: "ok", care: { kind: "answered" } });
    expect(en.status === "ok" && en.reply).toMatch(/Today:.*BP tablet.*I haven't heard yet.*later today/);
    const te = await say(e, providers, "ఈరోజు నా మందులు ఏమిటి");
    expect(te.status === "ok" && te.reply).toContain("ఈరోజు:");
    const hi = await say(e, providers, "आज की मेरी दवाइयाँ क्या हैं");
    expect(hi.status === "ok" && hi.reply).toContain("आज:");
    expect(calls()).toBe(0);
    for (const r of [en, te, hi]) expect(r.status === "ok" && r.reply).not.toMatch(/missed|verified/i);
  });

  it("reflects what the elder reported, and never invents a status", async () => {
    const e = await elder();
    const [med] = await getDb().select().from(schema.medications).limit(1);
    await getDb().insert(schema.medicationReports).values({ householdId: e.householdId, elderId: e.userId, medicationId: med.id, slot: "morning", localDate: "2026-11-28", status: "taken", source: "elder_voice", reportedAt: NOW, excerpt: "x" });
    const { providers } = rig();
    const out = await say(e, providers, "tell me my day");
    expect(out.status === "ok" && out.reply).toContain("you told me you took it");
  });

  it("family plans come only from what the elder asked to be remembered, and only with consent", async () => {
    const e = await elder();
    const { providers } = rig([JSON.stringify({ mode: "continue", emotion: "warm", text: "Okay." }), JSON.stringify({ op: "remember", kind: "visit", label: "Ravi visit", value: "Ravi is coming on Sunday" })]);
    const none = await say(e, providers, "who is coming today");
    // Nothing stored: the model answers from the conversation (short-term context); the fixed "I don't know" sentence is gone.
    expect(none.status === "ok" && none.reply).toBe("Okay.");
    await say(e, providers, "remember that Ravi is coming on Sunday");
    await say(e, providers, "yes");
    const some = await say(e, providers, "who is coming today");
    expect(some.status === "ok" && some.reply).toContain("Ravi is coming on Sunday");
  });

  it("wellbeing: reads back what the elder told today, and asks gently when nothing was said", async () => {
    const e = await elder();
    const { providers } = rig();
    const empty = await say(e, providers, "how have I been feeling today");
    expect(empty.status === "ok" && empty.reply).toContain("You haven't told me how you feel today");
    await getDb().insert(schema.wellnessEvents).values({ householdId: e.householdId, elderId: e.userId, kind: "mood", label: "feeling tired", elderWords: "x", localDate: "2026-11-28" });
    const some = await say(e, providers, "how have I been feeling today");
    expect(some.status === "ok" && some.reply).toContain("feeling tired");
  });
});

describe("My Day detection does not steal other requests", () => {
  it.each(["what medicines do I have today", "what is my schedule", "మీరు ఈరోజు నా మందులు ఏవి చెప్పు", "आज कौन सी दवा है बताओ", "who is visiting", "ee roju nenu emi tablets vesukovali"])("matches %s", (t) => expect(myDayAsk(t)).not.toBeNull());
  it.each(["did I take my BP tablet", "I took my tablet today", "ఈరోజు నేను టాబ్లెట్ వేసుకున్నాను", "good morning", "I feel tired today"])("ignores %s", (t) => expect(myDayAsk(t)).toBeNull());
});
