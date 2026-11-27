import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { ProviderError, type VoiceProviders } from "@/server/providers/types";
import { wellnessKindCount } from "@/server/care/wellness";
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
const main = (care: object) => JSON.stringify({ mode: "continue", emotion: "warm", text: "అయ్యో.", care });
const stub = (replies: (string | Error)[]): { p: VoiceProviders; calls: () => number } => {
  let i = 0;
  return {
    calls: () => i,
    p: {
      stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
      chat: { reply: async () => { const r = replies[Math.min(i++, replies.length - 1)]; if (r instanceof Error) throw r; return r; } },
      tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
    },
  };
};
const labels = async () => (await getDb().select().from(schema.wellnessEvents)).map((r) => `${r.kind}:${r.label}`).sort();
const run = async (p: VoiceProviders, text: string, key: string) => runVoiceTurn({ actor: await elder(), providers: p, input: { text }, idempotencyKey: key, now: NOW });

describe("one message, several notes", () => {
  it("counts the kinds of note the words suggest", () => {
    expect(wellnessKindCount("I had two idlis and my knee hurts")).toBe(2);
    expect(wellnessKindCount("my knee hurts")).toBe(1);
    expect(wellnessKindCount("good morning")).toBe(0);
  });
  it("when the reply carried one note but the words suggest more, all of them are kept (once)", async () => {
    const { p } = stub([main({ action: "report_wellness", kind: "symptom", label: "knee hurts" }), JSON.stringify({ notes: [{ kind: "meal", label: "two idlis" }, { kind: "symptom", label: "knee hurts" }] })]);
    const out = await run(p, "I had two idlis for breakfast and my knee hurts a little", "mm1");
    expect(out).toMatchObject({ care: { kind: "noted" } });
    expect(await labels()).toEqual(["meal:two idlis", "symptom:knee hurts"]);
  });
  it("if the extra question fails, the note the reply did carry is still saved, and nothing is invented", async () => {
    const { p } = stub([main({ action: "report_wellness", kind: "symptom", label: "knee hurts" }), new ProviderError("gemini", "unavailable", "busy")]);
    await run(p, "I had two idlis for breakfast and my knee hurts a little", "mm2");
    expect(await labels()).toEqual(["symptom:knee hurts"]);
  });
  it("a single-kind message costs no extra call", async () => {
    const { p, calls } = stub([main({ action: "report_wellness", kind: "symptom", label: "knee hurts" })]);
    await run(p, "my knee hurts a little", "mm3");
    expect(calls()).toBe(1);
    expect(await labels()).toEqual(["symptom:knee hurts"]);
  });
});
