import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { setConsent } from "@/server/consent";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
// Sprint 2026-12-13: failures found by scripts/live-multi-intent.mjs on r11 (docs/phase-reports/live-multi-intent.json).
// The model is scripted, so each case is deterministic: it isolates what the CODE does with a given model reply.
// Cases marked RED fail on r11 source. They document the bug; the fix must turn them green without touching the SAFETY cases.
const NOW = new Date("2026-11-28T02:45:00Z"); // morning in India

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const actor = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await setConsent(actor, true);
  return actor;
}
const main = (care: object) => JSON.stringify({ mode: "continue", emotion: "warm", text: "సరే.", care });
const stub = (replies: string[]) => {
  let i = 0;
  const p: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
    chat: { reply: async () => replies[Math.min(i++, replies.length - 1)] },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { p, calls: () => i };
};
const wellness = async () => (await getDb().select().from(schema.wellnessEvents)).map((r) => r.kind).sort();
const reports = async () => getDb().select().from(schema.medicationReports);
const pending = async () => getDb().select().from(schema.pendingCareActions);
let key = 0;
const say = (a: Awaited<ReturnType<typeof elder>>, p: VoiceProviders, text: string, at = NOW) =>
  runVoiceTurn({ actor: a, providers: p, input: { text }, idempotencyKey: `mi-${String(++key).padStart(5, "0")}`, now: at });

describe("RED: three notes in one sentence (live: 'I slept badly, had two idlis, and my knee hurts' lost the knee)", () => {
  it("keeps all three kinds when the reply's note and the follow-up overlap", async () => {
    const a = await elder();
    // The reply proposes the sleep note; the narrow follow-up returns all three (the model repeats the first, as it often does).
    const NOTES = JSON.stringify({ notes: [{ kind: "sleep", label: "slept badly" }, { kind: "meal", label: "two idlis" }, { kind: "symptom", label: "knee hurts" }] });
    const { p } = stub([main({ action: "report_wellness", kind: "sleep", label: "slept badly" }), NOTES]);
    await say(a, p, "I slept badly, had two idlis, and my knee hurts");
    expect(await wellness()).toEqual(["meal", "sleep", "symptom"]);
  });
});

describe("RED: two medicines named in one sentence (live: asked 'which one?' although both were named)", () => {
  it("asks to confirm the first named medicine instead of asking which one", async () => {
    const a = await elder();
    const { p } = stub([main({ action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" })]);
    const out = await say(a, p, "I took my BP tablet and my sugar tablet this morning");
    expect(out).toMatchObject({ care: { kind: "confirmation_needed" } });
    expect(await reports()).toHaveLength(0); // nothing written before the yes
    expect(await pending()).toHaveLength(1);
  });
});

describe("RED: 'took it but I feel dizzy' when the model leaves the status empty (live English case)", () => {
  it("a plain past-tense 'took', with no negation, is confirmed rather than asked 'did you take it or not'", async () => {
    const a = await elder();
    const { p } = stub([main({ action: "report_medication", medication: "BP tablet", status: null, slot: "morning" })]);
    const out = await say(a, p, "I took my BP tablet this morning but I feel dizzy");
    expect(out).toMatchObject({ care: { kind: "confirmation_needed" } });
    expect(await reports()).toHaveLength(0);
  });
});

describe("SAFETY (must stay green before and after any fix)", () => {
  it("taken + not taken in one sentence never records 'taken' for either medicine", async () => {
    const a = await elder();
    const { p } = stub([main({ action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" })]);
    const out = await say(a, p, "I took my BP tablet this morning but I did not take my sugar tablet");
    expect(out).not.toMatchObject({ care: { kind: "recorded" } });
    expect(await reports()).toHaveLength(0);
  });

  it("a negated report is never turned into 'taken'", async () => {
    const a = await elder();
    const { p } = stub([main({ action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" })]);
    await say(a, p, "I didn't take my BP tablet this morning");
    expect(await reports()).toHaveLength(0);
    expect(await pending()).toHaveLength(0);
  });

  it("a hypothetical is not a report, even with an empty status", async () => {
    const a = await elder();
    const { p } = stub([main({ action: "report_medication", medication: "BP tablet", status: null })]);
    await say(a, p, "if I took my BP tablet now would I feel dizzy");
    expect(await reports()).toHaveLength(0);
    expect(await pending()).toHaveLength(0);
  });
});
