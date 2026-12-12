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
// A timed-out or cancelled turn writes nothing; asking again with the same key writes exactly once, however the retries overlap.
const NOW = new Date("2026-11-28T02:45:00Z");
const SAID = "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi";
const MED = JSON.stringify({ action: "report_medication", medication: "BP tablet", status: "taken", slot: "morning" });
const NOTES = JSON.stringify({ notes: [{ kind: "symptom", label: "tired ga undi" }] });
const main = (care: object) => JSON.stringify({ mode: "continue", emotion: "warm", text: "అయ్యో.", care });

async function elder() {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "test" });
  const { code } = await createInvite((await resolveSession(demo.token))!, "elder");
  const actor = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await setConsent(actor, true); // already agreed to sharing: the spoken question has its own test (spoken-sharing-ask)
  return actor;
}
/** A model that answers per call index; "stall" never answers until the request is aborted. */
const model = (script: (string | "stall")[]): VoiceProviders => {
  let i = 0;
  return {
    stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
    chat: { reply: async ({ signal }) => { const r = script[Math.min(i++, script.length - 1)]; if (r !== "stall") return r; return new Promise<string>((_ok, no) => signal!.addEventListener("abort", () => no(signal!.reason))); } },
    tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/mpeg" }) },
  };
};
const rows = async () => ({
  turns: (await getDb().select().from(schema.conversationTurns)).length,
  wellness: (await getDb().select().from(schema.wellnessEvents)).length,
  reports: (await getDb().select().from(schema.medicationReports)).length,
  pending: (await getDb().select().from(schema.pendingCareActions)).length,
});

describe("timeout, cancellation and retry", () => {
  it("a stalled model times out with nothing stored, and the same-key retry stores one turn, one note, one proposal", async () => {
    const a = await elder();
    const stalled = model(["stall"]);
    await expect(runVoiceTurn({ actor: a, providers: stalled, input: { text: SAID }, idempotencyKey: "idem-0001", now: NOW, signal: AbortSignal.timeout(150) })).rejects.toThrow();
    expect(await rows()).toEqual({ turns: 0, wellness: 0, reports: 0, pending: 0 });

    const ok = model([main({ action: "report_wellness", kind: "symptom", label: "tired ga undi" }), MED]);
    await runVoiceTurn({ actor: a, providers: ok, input: { text: SAID }, idempotencyKey: "idem-0001", now: NOW });
    expect(await rows()).toEqual({ turns: 2, wellness: 1, reports: 0, pending: 1 });
  });

  it("a cancelled request (person pressed Stop) writes nothing", async () => {
    const a = await elder();
    const ctrl = new AbortController();
    const p = runVoiceTurn({ actor: a, providers: model(["stall"]), input: { text: SAID }, idempotencyKey: "idem-0002", now: NOW, signal: ctrl.signal });
    setTimeout(() => ctrl.abort(new Error("stopped")), 100);
    await expect(p).rejects.toThrow();
    expect(await rows()).toEqual({ turns: 0, wellness: 0, reports: 0, pending: 0 });
  });

  it("the same finished turn sent three times, two of them at once, adds no duplicate care row", async () => {
    const a = await elder();
    const script = [main({ action: "report_wellness", kind: "symptom", label: "tired ga undi" }), MED, NOTES];
    const send = () => runVoiceTurn({ actor: a, providers: model(script), input: { text: SAID }, idempotencyKey: "idem-0003", now: NOW });
    await Promise.allSettled([send(), send()]);
    const replay = await send();
    expect(replay).toMatchObject({ status: "ok", replayed: true });
    expect(await rows()).toEqual({ turns: 2, wellness: 1, reports: 0, pending: 1 });
  });

  it("a yes retried after a lost response confirms the medicine once", async () => {
    const a = await elder();
    await runVoiceTurn({ actor: a, providers: model([main({ action: "report_wellness", kind: "symptom", label: "tired ga undi" }), MED]), input: { text: SAID }, idempotencyKey: "idem-0004", now: NOW });
    const later = new Date(NOW.getTime() + 30_000);
    const yes = () => runVoiceTurn({ actor: a, providers: model([main({})]), input: { text: "yes" }, idempotencyKey: "idem-0005", now: later });
    await Promise.allSettled([yes(), yes()]);
    await yes();
    expect((await rows()).reports).toBe(1);
  });
});
