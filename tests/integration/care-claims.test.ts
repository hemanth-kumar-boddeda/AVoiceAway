import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { ProviderError, type VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
const MORNING = new Date("2026-11-28T02:45:00Z");

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
}
const model = (text: string, care?: object) => JSON.stringify({ mode: "continue", emotion: "warm", text, ...(care ? { care } : {}) });
const providers = (replies: (string | Error)[]): VoiceProviders => {
  let i = 0;
  return {
    stt: { transcribe: async () => ({ text: "x", languageCode: "te-IN", languageProbability: 1 }) },
    chat: { reply: async () => { const r = replies[Math.min(i++, replies.length - 1)]; if (r instanceof Error) throw r; return r; } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
};
const run = (e: Awaited<ReturnType<typeof elder>>, p: VoiceProviders, text: string, key: string) => runVoiceTurn({ actor: e, providers: p, input: { text }, idempotencyKey: key, now: MORNING });

describe("AVoiceAway never claims a record that does not exist", () => {
  it("a model that says it saved something has that sentence removed before it is stored or spoken", async () => {
    const e = await elder();
    const out = await run(e, providers([model("Lovely. I've noted that for you. Was it sweet?")]), "I had tea with my friend", "c1");
    expect(out).toMatchObject({ status: "ok", reply: "Lovely. Was it sweet?" });
    const stored = (await getDb().select().from(schema.conversationTurns)).map((r) => r.text).join(" ");
    expect(stored).not.toMatch(/noted/i);
    expect(await getDb().select().from(schema.wellnessEvents)).toHaveLength(0);
  });

  it("a medicine statement that could not be checked is asked about, never answered with a made-up 'saved'", async () => {
    const e = await elder();
    // The main reply claims it wrote the report; the narrow follow-up fails.
    const p = providers([model("అలాగే, ఈరోజు sugar tablet వేసుకున్నారని రాసుకున్నాను."), new ProviderError("gemini", "unavailable", "busy")]);
    const out = await run(e, p, "sugar tablet vesukunna", "c2");
    expect(out).toMatchObject({ status: "ok", care: { kind: "clarify", detail: { reason: "care_check_failed" } } });
    expect(out.status === "ok" && out.reply).toBe("వేసుకున్నారా, వేసుకోలేదా? ఒకసారి స్పష్టంగా చెప్పండి.");
    expect(await getDb().select().from(schema.medicationReports)).toHaveLength(0);
    expect(await getDb().select().from(schema.pendingCareActions)).toHaveLength(0);
  });

  it("when the follow-up works but finds no report (for example 'my tablet is finished'), the model's reply stands without claims", async () => {
    const e = await elder();
    const p = providers([model("అయ్యో, అలాగా. రాసుకున్నాను."), JSON.stringify({ action: "none" })]);
    const out = await run(e, p, "my BP tablet is almost finished", "c3");
    expect(out).toMatchObject({ status: "ok", care: null, reply: "అయ్యో, అలాగా." });
  });
});
