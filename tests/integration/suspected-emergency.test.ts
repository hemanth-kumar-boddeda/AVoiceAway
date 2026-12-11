import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { caregiverAlerts, dispatchDue, raiseAlert } from "@/server/alerts/service";
import { type Telephony } from "@/server/alerts/telephony";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { markPresenterHousehold } from "@/server/presenter";
import type { VoiceProviders } from "@/server/providers/types";
import { runVoiceTurn } from "@/server/voice/turn";
import { URGENT_REPLIES } from "@/server/voice/urgent";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Phase 7: a spoken emergency the speech recogniser garbled still gets the 112 guidance and a family alert, labelled
// uncertain. Words the model writes (even "call 112") never raise an alert.
const T0 = new Date("2026-11-28T04:00:00Z");
const GARBLED = "నాకు చాకీలో చాలా నొప్పిగా ఉంది"; // "ఛాతీ" (chest) heard as "చాకీ", as Sarvam did in the live run
const WAV = new Uint8Array(64); // content is irrelevant: the speech-to-text double returns the transcript below

async function household(opts: { consent?: boolean } = {}) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const cg = (await resolveSession(demo.token))!;
  const { code } = await createInvite(cg, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  if (opts.consent !== false) await setConsent(elder, true);
  await getDb().update(schema.users).set({ phone: "+919876500001", displayName: "Ravi" }).where(eq(schema.users.id, cg.userId));
  return { elder, cg };
}
const heard = (text: string, chat: () => Promise<string> = async () => JSON.stringify({ mode: "continue", emotion: "warm", text: "ok" })): VoiceProviders => ({
  stt: { transcribe: async () => ({ text, languageCode: "te-IN", languageProbability: 0.9 }) },
  chat: { reply: chat },
  tts: { speak: async () => { throw new Error("no voice"); } },
});
const alertsRows = () => getDb().select().from(schema.alerts);
const notes = () => getDb().select().from(schema.notifications);

describe("a garbled but credible emergency", () => {
  it("gives the fixed 112 guidance at once, raises ONE alert marked uncertain, and queues the family notices unsent", async () => {
    const { elder } = await household();
    let modelCalls = 0;
    const out = await runVoiceTurn({ actor: elder, providers: heard(GARBLED, async () => (modelCalls++, "never")), input: { wav: WAV }, idempotencyKey: "sus-0001", now: T0 });
    expect(modelCalls).toBe(0); // no model in the way of the guidance
    expect(out).toMatchObject({ status: "ok", guidance: "fixed", alert: { duplicate: false, familyAlerted: true } });
    expect(out.status === "ok" && out.reply).toBe(URGENT_REPLIES["te-IN"]);
    expect(await alertsRows()).toMatchObject([{ source: "spoken", urgentKind: "chest", uncertain: true }]);
    expect((await notes()).every((n) => n.state === "pending")).toBe(true); // queued, not claimed as sent
  });

  it("is told to the family as unclear, and never claims a confirmed emergency or that help is coming", async () => {
    const { elder, cg } = await household();
    // Raised directly (as the voice turn does) so the background send that a voice turn starts cannot race this check.
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "spoken", urgentKind: "chest", uncertain: true, now: T0 });
    const sent: string[] = [];
    const tel: Telephony = { configured: true, receipts: false, send: async (m) => (sent.push(m.text), { providerRef: "SM1" }) };
    await markPresenterHousehold(elder.householdId);
    await dispatchDue(tel, T0, { PRESENTER_TOKEN: "synthetic-presenter-token-for-tests-000001", TELEPHONY_ALLOW_SYNTHETIC: "1", TELEPHONY_AUTHORIZED_NUMBERS: "+919876500001" });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/unclear|not sure/i);
    expect(sent[0]).not.toMatch(/help is (coming|on the way)/i);
    const sms = (await notes()).find((n) => n.channel === "sms")!;
    expect(sms.state).toBe("provider_accepted"); // accepted by the provider, NOT delivered
    expect(sms.state).not.toBe("delivered");
    expect((await caregiverAlerts(cg, T0))[0]).toMatchObject({ uncertain: true });
  });

  it("without the elder's consent the family is not told, and guidance is still given", async () => {
    const { elder } = await household({ consent: false });
    const out = await runVoiceTurn({ actor: elder, providers: heard(GARBLED), input: { wav: WAV }, idempotencyKey: "sus-0003", now: T0 });
    expect(out).toMatchObject({ guidance: "fixed", alert: { familyAlerted: false } });
    expect(await notes()).toHaveLength(0);
  });

  it("is idempotent: the same request and a repeat cry reuse one alert; a clear emergency then removes the 'unclear' label", async () => {
    const { elder } = await household();
    const first = await runVoiceTurn({ actor: elder, providers: heard(GARBLED), input: { wav: WAV }, idempotencyKey: "sus-0004", now: T0 });
    const replay = await runVoiceTurn({ actor: elder, providers: heard(GARBLED), input: { wav: WAV }, idempotencyKey: "sus-0004", now: T0 });
    expect(replay).toMatchObject({ replayed: true });
    expect(first.status === "ok" && replay.status === "ok" && replay.turnId).toBe(first.status === "ok" && first.turnId);
    await runVoiceTurn({ actor: elder, providers: heard(GARBLED), input: { wav: WAV }, idempotencyKey: "sus-0005", now: new Date(T0.getTime() + 20_000) });
    expect(await alertsRows()).toHaveLength(1);
    expect(await notes()).toHaveLength(2); // one in-app, one text: not more
    await runVoiceTurn({ actor: elder, providers: heard("నాకు ఛాతీ నొప్పిగా ఉంది"), input: { wav: WAV }, idempotencyKey: "sus-0006", now: new Date(T0.getTime() + 40_000) });
    expect(await alertsRows()).toMatchObject([{ uncertain: false }]);
    // ...and a later unclear one never turns a clear alert back into an unclear one
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "spoken", urgentKind: "chest", uncertain: true, now: new Date(T0.getTime() + 60_000) });
    expect(await alertsRows()).toMatchObject([{ uncertain: false }]);
  });

  it("household isolation: another household sees nothing", async () => {
    const a = await household();
    const b = await household();
    await runVoiceTurn({ actor: a.elder, providers: heard(GARBLED), input: { wav: WAV }, idempotencyKey: "sus-0007", now: T0 });
    expect(await caregiverAlerts(b.cg, T0)).toEqual([]);
    expect((await alertsRows()).every((r) => r.householdId === a.elder.householdId)).toBe(true);
  });
});

describe("no alert without a credible personal emergency", () => {
  it.each([
    ["negated", "నాకు చాకీలో నొప్పి లేదు"],
    ["yesterday", "నిన్న నాకు చాకీలో నొప్పి వచ్చింది"],
    ["another person", "మా ఆయనకు చాకీలో నొప్పి ఉంది"],
    ["hypothetical", "ఒకవేళ చాకీలో నొప్పి వస్తే ఏం చేయాలి"],
    ["pain with no chest word", "నాకు చాలా నొప్పిగా ఉంది"],
    ["chest word without pain", "ఛాతీ గురించి చెప్పండి"],
    ["TV programme", "టీవీలో ఒకాయనకు చాకీలో నొప్పి వచ్చింది"],
  ])("%s raises nothing", async (_n, text) => {
    const { elder } = await household();
    const out = await runVoiceTurn({ actor: elder, providers: heard(text), input: { wav: WAV }, idempotencyKey: "sus-1000", now: T0 });
    expect(out).toMatchObject({ status: "ok", guidance: null });
    expect(await alertsRows()).toHaveLength(0);
  });

  it("words the model writes never raise an alert, even 'call 112' (general information, fictional events)", async () => {
    const { elder } = await household();
    const say = (text: string) => async () => JSON.stringify({ mode: "continue", emotion: "warm", text });
    for (const [i, [said, modelSays]] of [
      ["what number is the ambulance", "In an emergency you can call 112."],
      ["in the serial the hero had a heart problem", "Oh no, he should call 112 right away."],
      ["tell me about the emergency number", "The emergency number in India is 112. Call 112 if anyone is in danger."],
    ].entries())
      await runVoiceTurn({ actor: elder, providers: heard(said, say(modelSays)), input: { text: said }, idempotencyKey: `sus-11${i}`, now: T0 });
    expect(await alertsRows()).toHaveLength(0);
  });
});
