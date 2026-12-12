import { describe, expect, it } from "vitest";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { setConsent } from "@/server/consent";
import { ProviderError, type VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();
// Phase 8 demo check: "I took my BP tablet, but I feel tired" holds two things. The model proposes only one of them, so the
// other is asked with a narrow question. Both are kept; the medicine still waits for the person's yes (nothing is verified).
const NOW = new Date("2026-11-28T02:45:00Z");
const SAID = "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi";

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  const actor = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await setConsent(actor, true); // already agreed to sharing: the spoken question has its own test (spoken-sharing-ask)
  return actor;
}
const main = (care: object) => JSON.stringify({ mode: "continue", emotion: "warm", text: "అయ్యో.", care });
const stub = (replies: (string | Error)[]) => {
  let i = 0;
  const p: VoiceProviders = {
    stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
    chat: { reply: async () => { const r = replies[Math.min(i++, replies.length - 1)]; if (r instanceof Error) throw r; return r; } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
  return { p, calls: () => i };
};
const MED = JSON.stringify({ action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" });
const NOTES = JSON.stringify({ notes: [{ kind: "symptom", label: "tired ga undi" }] });
const wellness = async () => (await getDb().select().from(schema.wellnessEvents)).map((r) => `${r.kind}:${r.label}`);
const reports = async () => getDb().select().from(schema.medicationReports);
const pending = async () => getDb().select().from(schema.pendingCareActions);

describe("a medicine report and a feeling in one sentence", () => {
  it("model proposed only the feeling: the medicine is still asked about, and the feeling is kept", async () => {
    const a = await elder();
    const { p } = stub([main({ action: "report_wellness", kind: "symptom", label: "tired ga undi" }), MED]);
    const out = await runVoiceTurn({ actor: a, providers: p, input: { text: SAID }, idempotencyKey: "mx-0001", now: NOW });
    expect(out).toMatchObject({ care: { kind: "confirmation_needed", detail: { alsoNoted: ["symptom"] } } });
    expect(await wellness()).toEqual(["symptom:tired ga undi"]);
    expect(await reports()).toHaveLength(0); // not written until the person says yes
    expect(await pending()).toHaveLength(1);
  });

  it("model proposed only the medicine: the feeling is kept too", async () => {
    const a = await elder();
    const { p } = stub([main({ action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" }), NOTES]);
    const out = await runVoiceTurn({ actor: a, providers: p, input: { text: SAID }, idempotencyKey: "mx-0002", now: NOW });
    expect(out).toMatchObject({ care: { kind: "confirmation_needed", detail: { alsoNoted: ["symptom"] } } });
    expect(await wellness()).toEqual(["symptom:tired ga undi"]);
    expect(await reports()).toHaveLength(0);
  });

  it("a spoken yes then records exactly one medicine report", async () => {
    const a = await elder();
    const { p } = stub([main({ action: "report_wellness", kind: "symptom", label: "tired ga undi" }), MED, main({})]);
    await runVoiceTurn({ actor: a, providers: p, input: { text: SAID }, idempotencyKey: "mx-0003", now: NOW });
    await runVoiceTurn({ actor: a, providers: p, input: { text: "yes" }, idempotencyKey: "mx-0004", now: new Date(NOW.getTime() + 30_000) });
    const rows = await reports();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "taken", slot: "morning" });
    expect(await wellness()).toEqual(["symptom:tired ga undi"]);
  });

  it("if the extra check fails, the single note stays and no medicine is invented", async () => {
    const a = await elder();
    const { p } = stub([main({ action: "report_wellness", kind: "symptom", label: "tired ga undi" }), new ProviderError("gemini", "unavailable", "busy")]);
    const out = await runVoiceTurn({ actor: a, providers: p, input: { text: SAID }, idempotencyKey: "mx-0005", now: NOW });
    expect(out).toMatchObject({ care: { kind: "noted" } });
    expect(await reports()).toHaveLength(0);
    expect(await pending()).toHaveLength(0);
  });

  it("a feeling with no medicine word costs no extra model call", async () => {
    const a = await elder();
    const { p, calls } = stub([main({ action: "report_wellness", kind: "symptom", label: "tired" })]);
    await runVoiceTurn({ actor: a, providers: p, input: { text: "I feel a little tired today" }, idempotencyKey: "mx-0006", now: NOW });
    expect(calls()).toBe(1);
  });

  it("a question or a hypothetical about the tablet is never turned into a report", async () => {
    const a = await elder();
    const { p } = stub([main({ action: "report_wellness", kind: "symptom", label: "tired" }), MED]);
    await runVoiceTurn({ actor: a, providers: p, input: { text: "Did I take my BP tablet? I feel tired" }, idempotencyKey: "mx-0007", now: NOW });
    expect(await pending()).toHaveLength(0);
    expect(await reports()).toHaveLength(0);
  });
});
