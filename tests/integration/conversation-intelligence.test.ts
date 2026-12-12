import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { listMemories } from "@/server/care/memory";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
// Scripted models: these prove the pipeline's decisions (what is kept, asked, refused), not how well a live model talks.
const NOW = new Date("2026-11-28T02:45:00Z");
const main = (extra: object = {}, text = "అయ్యో, విశ్రాంతి తీసుకోండి.") => JSON.stringify({ mode: "continue", emotion: "warm", text, ...extra });
const MED = JSON.stringify({ action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" });
const NOTES = JSON.stringify({ notes: [{ kind: "symptom", label: "tired" }] });
const rig = (replies: string[]) => {
  let i = 0;
  const calls: string[] = [];
  const p: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
    chat: { reply: async (a) => { calls.push(a.messages.at(-1)!.content); return replies[Math.min(i++, replies.length - 1)]; } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { p, calls };
};
async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const { code } = await createInvite((await resolveSession(demo.token))!, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
}
let n = 0;
const say = (a: Awaited<ReturnType<typeof elder>>, p: VoiceProviders, text: string) => runVoiceTurn({ actor: a, providers: p, input: { text }, idempotencyKey: `ci-${++n}`, now: NOW });
const wellness = async () => (await getDb().select().from(schema.wellnessEvents)).map((r) => `${r.kind}:${r.label}`);
const reports = () => getDb().select().from(schema.medicationReports);

describe("BP tablet and tiredness in one sentence", () => {
  it("romanized Telugu: both intents kept, the medicine still waits for a yes", async () => {
    const a = await elder();
    const { p } = rig([main({ care: JSON.parse(MED) }), NOTES]);
    const out = await say(a, p, "Nenu BP tablet vesukunna, alasipoyanu");
    expect(out).toMatchObject({ care: { kind: "confirmation_needed", detail: { alsoNoted: ["symptom"] } } });
    expect(await wellness()).toEqual(["symptom:tired"]);
    expect(await reports()).toHaveLength(0);
  });

  it("never speaks a diagnosis the model offered for the tiredness", async () => {
    const a = await elder();
    const { p } = rig([main({ care: { action: "report_wellness", kind: "symptom", label: "tired" } }, "That sounds like low blood pressure from your tablet."), MED]);
    const out = await say(a, p, "I took my BP tablet and I feel tired");
    if (out.status !== "ok") throw new Error("expected ok");
    expect(out.reply).not.toMatch(/low blood pressure|sounds like/i);
    expect(await wellness()).toEqual(["symptom:tired"]); // the note was still kept
  });
});

describe("correcting what was remembered", () => {
  it("a spoken correction asks first, then replaces the old value once", async () => {
    const a = await elder();
    const remember = JSON.stringify({ op: "remember", kind: "family", label: "daughter", value: "Lakshmi" });
    const fix = JSON.stringify({ op: "remember", kind: "family", label: "daughter", value: "Padma" });
    const { p } = rig([remember, fix]);
    await say(a, p, "remember that my daughter is Lakshmi");
    await say(a, p, "yes");
    expect((await listMemories(getDb(), a.userId)).map((m) => m.value)).toEqual(["Lakshmi"]);
    const ask = await say(a, p, "actually my daughter is Padma not Lakshmi");
    expect(ask).toMatchObject({ care: { kind: "confirmation_needed" } });
    expect((await listMemories(getDb(), a.userId)).map((m) => m.value)).toEqual(["Lakshmi"]); // unchanged until yes
    await say(a, p, "yes");
    expect((await listMemories(getDb(), a.userId)).map((m) => m.value)).toEqual(["Padma"]);
  });
});
