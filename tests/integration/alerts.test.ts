import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { acknowledgeAlert, acknowledgeByKeypress, applyProviderReceipt, caregiverAlerts, closeAlertByElder, dispatchDue, elderAlertStatus, escalateDue, POLICY, raiseAlert, recordReceipt } from "@/server/alerts/service";
import { createTwilio, E164, type Telephony } from "@/server/alerts/telephony";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { markPresenterHousehold } from "@/server/presenter";
import { ProviderError, type VoiceProviders } from "@/server/providers/types";
import { URGENT_REPLIES } from "@/server/voice/urgent";
import { runVoiceTurn } from "@/server/voice/turn";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const T0 = new Date("2026-11-28T04:00:00Z");
const after = (ms: number) => new Date(T0.getTime() + ms);
// Finale hardening: real calls also need presenter access configured and a household the presenter started.
const PRESENTER = { PRESENTER_TOKEN: "synthetic-presenter-token-for-tests-000001" };
const LIVE = { ...PRESENTER, TELEPHONY_ALLOW_SYNTHETIC: "1", TELEPHONY_AUTHORIZED_NUMBERS: "+919876500001,+919876500002,+919876543210" }; // the demo household may ring ONLY these fake numbers in these tests; nothing real is ever called

async function household(opts: { consent?: boolean; phones?: (string | null)[]; presenter?: boolean } = {}) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const first = (await resolveSession(demo.token))!;
  if (opts.presenter !== false) await markPresenterHousehold(first.householdId);
  const { code } = await createInvite(first, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  if (opts.consent !== false) await setConsent(elder, true);
  const caregivers = [first];
  for (let i = 1; i < (opts.phones?.length ?? 1); i++) {
    const inv = await createInvite(first, "caregiver");
    caregivers.push((await resolveSession((await redeemInvite({ code: inv.code, deviceLabel: `c${i}`, displayName: `Caregiver ${i + 1}` })).token))!);
  }
  for (const [i, phone] of (opts.phones ?? ["+919876500001"]).entries()) await getDb().update(schema.users).set({ phone, displayName: `Caregiver ${i + 1}` }).where(eq(schema.users.id, caregivers[i].userId));
  return { elder, caregivers };
}

const rows = () => getDb().select().from(schema.notifications);
const alertsRows = () => getDb().select().from(schema.alerts);

type Sent = { url: string; form: URLSearchParams };
/** A stand-in for Twilio's HTTP API. It is a test double: nothing here reaches a network or a phone. */
function twilioDouble(respond: (n: number) => Response) {
  const sent: Sent[] = [];
  const telephony = createTwilio({
    accountSid: "ACtest",
    authToken: "tok",
    from: "+15005550006",
    baseUrl: "https://avoiceaway.example",
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), form: new URLSearchParams(String(init?.body)) });
      return respond(sent.length);
    }) as typeof fetch,
  });
  return { telephony, sent };
}
const accepted = (sid = "SM1") => new Response(JSON.stringify({ sid }), { status: 201 });
const providers = (): VoiceProviders => ({
  stt: { transcribe: async () => ({ text: "x", languageCode: "en-IN", languageProbability: 1 }) },
  chat: { reply: async () => { throw new ProviderError("gemini", "unavailable", "down"); } },
  tts: { speak: async () => { throw new ProviderError("elevenlabs", "unavailable", "down"); } },
});

describe("a spoken emergency raises a real alert and still gives the fixed guidance", () => {
  it("chest pain said aloud: fixed 112 guidance, one alert, in-app notices for every caregiver, texts only for those with a number", async () => {
    const { elder } = await household({ phones: ["+919876500001", null] });
    const out = await runVoiceTurn({ actor: elder, providers: providers(), input: { text: "I have chest pain" }, idempotencyKey: "al-0001", now: T0 });
    expect(out).toMatchObject({ status: "ok", guidance: "fixed", alert: { familyAlerted: true, duplicate: false } });
    expect(out.status === "ok" && out.reply).toBe(URGENT_REPLIES["en-IN"]); // the guidance is unchanged
    expect((await alertsRows())).toHaveLength(1);
    const n = await rows();
    expect(n.filter((x) => x.channel === "in_app")).toHaveLength(2);
    expect(n.filter((x) => x.channel === "sms")).toHaveLength(1);
    expect(n.every((x) => x.state === "pending")).toBe(true); // queued, NOT sent: nothing is claimed yet
  });

  it("works with the AI and the voice both down: no model or voice call is needed for the guidance or the alert", async () => {
    const { elder } = await household();
    const p = providers();
    let modelCalls = 0;
    p.chat.reply = async () => (modelCalls++, "never");
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text: "మా అమ్మ కాదు, నాకు ఛాతీ నొప్పి గా ఉంది" }, idempotencyKey: "al-0002", now: T0 });
    expect(modelCalls).toBe(0);
    expect(out).toMatchObject({ status: "ok", guidance: "fixed", alert: { duplicate: false } });
  });

  it.each([
    ["Telugu symptom", "నాకు ఊపిరి ఆడటం లేదు"],
    ["Hindi symptom", "मुझे सीने में दर्द है"],
    ["explicit request in English", "please call an ambulance"],
    ["explicit request in Telugu", "అంబులెన్స్ పిలవండి"],
    ["explicit request in Hindi", "एम्बुलेंस बुलाओ"],
  ])("%s raises an alert", async (_n, text) => {
    const { elder } = await household();
    const out = await runVoiceTurn({ actor: elder, providers: providers(), input: { text }, idempotencyKey: "al-0003", now: T0 });
    expect(out).toMatchObject({ guidance: "fixed", alert: { duplicate: false } });
  });

  it("a second cry for help does not spam the family: the open alert is reused", async () => {
    const { elder } = await household();
    await runVoiceTurn({ actor: elder, providers: providers(), input: { text: "chest pain" }, idempotencyKey: "al-0004", now: T0 });
    const again = await runVoiceTurn({ actor: elder, providers: providers(), input: { text: "my chest hurts" }, idempotencyKey: "al-0005", now: after(30_000) });
    expect(again).toMatchObject({ alert: { duplicate: true } });
    expect(await alertsRows()).toHaveLength(1);
    expect(await rows()).toHaveLength(2); // one in-app, one text: not four
  });

  it("without the elder's sharing consent the family is not notified, and the alert says so", async () => {
    const { elder } = await household({ consent: false });
    const out = await runVoiceTurn({ actor: elder, providers: providers(), input: { text: "chest pain" }, idempotencyKey: "al-0006", now: T0 });
    expect(out).toMatchObject({ guidance: "fixed", alert: { familyAlerted: false } });
    expect(await rows()).toHaveLength(0);
    expect((await elderAlertStatus(elder, "en-IN", after(1000)))?.text).toMatch(/could not send an alert to your family.*call 112/i);
  });

  it("negations, hypotheticals and other people raise nothing", async () => {
    const { elder } = await household();
    for (const [i, text] of ["I don't have chest pain", "what if I need an ambulance", "my neighbour needs an ambulance", "I can help you with that"].entries())
      await runVoiceTurn({ actor: elder, providers: { ...providers(), chat: { reply: async () => JSON.stringify({ mode: "continue", emotion: "warm", text: "ok" }) } }, input: { text }, idempotencyKey: `al-01${i}`, now: T0 });
    expect(await alertsRows()).toHaveLength(0);
  });

  it("if raising the alert fails, the person still gets the guidance and the turn is stored", async () => {
    const { elder } = await household();
    // Break the alert table for this one call, then restore it.
    await getDb().execute(sql`alter table alerts rename to alerts_off`);
    try {
      const out = await runVoiceTurn({ actor: elder, providers: providers(), input: { text: "chest pain" }, idempotencyKey: "al-0007", now: T0 });
      expect(out).toMatchObject({ status: "ok", guidance: "fixed", alert: null });
      expect((await getDb().select().from(schema.conversationTurns)).length).toBe(2);
    } finally {
      await getDb().execute(sql`alter table alerts_off rename to alerts`);
    }
  });
});

describe("a bare 'help me' is asked about, never assumed", () => {
  const say = (elder: Awaited<ReturnType<typeof household>>["elder"], text: string, key: string, at = T0) => runVoiceTurn({ actor: elder, providers: providers(), input: { text }, idempotencyKey: key, now: at });
  it("asks once, and raises an alert only on a plain yes", async () => {
    const { elder } = await household();
    const q = await say(elder, "help me", "hm-1");
    expect(q).toMatchObject({ care: { kind: "clarify", detail: { reason: "emergency_check" } } });
    expect(q.status === "ok" && q.reply).toMatch(/urgent help right now/i);
    expect(await alertsRows()).toHaveLength(0);
    const yes = await say(elder, "yes", "hm-2", after(10_000));
    expect(yes).toMatchObject({ guidance: "fixed", alert: { duplicate: false } });
    expect(await alertsRows()).toHaveLength(1);
  });
  it("a no closes the question and raises nothing", async () => {
    const { elder } = await household();
    await say(elder, "मदद चाहिए", "hm-3");
    const no = await say(elder, "no", "hm-4", after(10_000));
    expect(no.status === "ok" && no.reply).toMatch(/right here/i);
    expect(await alertsRows()).toHaveLength(0);
  });
  it("'help me with my tablet' is not a call for help", async () => {
    const { elder } = await household();
    const p = { ...providers(), chat: { reply: async () => JSON.stringify({ mode: "continue", emotion: "warm", text: "Sure." }) } };
    const out = await runVoiceTurn({ actor: elder, providers: p, input: { text: "help me with my tablet" }, idempotencyKey: "hm-5", now: T0 });
    expect(out).toMatchObject({ care: null });
    expect(await alertsRows()).toHaveLength(0);
  });
});

describe("nothing is sent that was not really sent", () => {
  it("with no provider configured, texts are recorded as failed with the reason, never as sent", async () => {
    const { elder } = await household();
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    const notConfigured: Telephony = { configured: false, receipts: false, send: async () => { throw new ProviderError("twilio", "not_configured", "x"); } };
    await dispatchDue(notConfigured, T0, LIVE);
    const sms = (await rows()).find((x) => x.channel === "sms")!;
    expect(sms).toMatchObject({ state: "failed", lastError: "provider_not_configured", providerRef: null });
    expect(sms.state).not.toBe("provider_accepted");
  });

  it("a demo household never reaches a phone unless the owner switched that on", async () => {
    const { elder } = await household();
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    const { telephony, sent } = twilioDouble(() => accepted());
    await dispatchDue(telephony, T0, { ...PRESENTER });
    expect(sent).toHaveLength(0);
    expect((await rows()).find((x) => x.channel === "sms")).toMatchObject({ state: "failed", lastError: "blocked_synthetic_household" });
  });

  it("even with synthetic calling on, a number that is not on the authorized list is never rung", async () => {
    const { elder } = await household(); // the caregiver's number is +919876500001
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    const { telephony, sent } = twilioDouble(() => accepted());
    await dispatchDue(telephony, T0, { ...PRESENTER, TELEPHONY_ALLOW_SYNTHETIC: "1", TELEPHONY_AUTHORIZED_NUMBERS: "+919876599999" });
    expect(sent).toHaveLength(0);
    expect((await rows()).find((x) => x.channel === "sms")).toMatchObject({ state: "failed", lastError: "number_not_authorized" });
    // And with the list empty, synthetic calling on is not enough on its own.
    const again = await household();
    await raiseAlert({ householdId: again.elder.householdId, elderId: again.elder.userId, source: "sos_button", now: T0 });
    await dispatchDue(twilioDouble(() => accepted()).telephony, T0, { ...PRESENTER, TELEPHONY_ALLOW_SYNTHETIC: "1" });
    expect((await rows()).filter((x) => x.lastError === "number_not_authorized").length).toBeGreaterThanOrEqual(2);
  });

  it("a caregiver without a phone number gets the in-app notice only", async () => {
    const { elder } = await household({ phones: [null] });
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    expect((await rows()).map((r) => r.channel)).toEqual(["in_app"]);
  });

  it("accepted by the provider is not delivered: it becomes delivered only on a signed carrier receipt", async () => {
    const { elder } = await household();
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    const { telephony, sent } = twilioDouble(() => accepted("SMabc"));
    await dispatchDue(telephony, T0, LIVE);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toContain("/Messages.json");
    expect(sent[0].form.get("To")).toBe("+919876500001");
    expect(sent[0].form.get("StatusCallback")).toMatch(/^https:\/\/avoiceaway\.example\/api\/telephony\/status\?n=/);
    expect(sent[0].form.get("Body")).not.toMatch(/chest|pain|breath/i); // the category stays in the app
    const sms = (await rows()).find((x) => x.channel === "sms")!;
    expect(sms).toMatchObject({ state: "provider_accepted", providerRef: "SMabc", attempts: 1 });

    expect(await applyProviderReceipt(sms.id, "sent")).toBe(false); // "sent" proves nothing new
    expect(await applyProviderReceipt(sms.id, "delivered")).toBe(true);
    expect((await rows()).find((x) => x.id === sms.id)).toMatchObject({ state: "delivered", evidence: expect.stringContaining("carrier delivery receipt") });
    expect(await applyProviderReceipt(sms.id, "failed")).toBe(false); // a late failure never undoes a delivery
    expect((await rows()).find((x) => x.id === sms.id)?.state).toBe("delivered");
  });

  it("a text the carrier reports undelivered is failed, with the reason", async () => {
    const { elder } = await household();
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    await dispatchDue(twilioDouble(() => accepted()).telephony, T0, LIVE);
    const sms = (await rows()).find((x) => x.channel === "sms")!;
    await applyProviderReceipt(sms.id, "undelivered");
    expect((await rows()).find((x) => x.id === sms.id)).toMatchObject({ state: "failed", lastError: "sms_undelivered" });
  });

  it("a passing provider error is retried with backoff, and gives up after three tries as failed", async () => {
    const { elder } = await household();
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    const { telephony, sent } = twilioDouble(() => new Response("", { status: 503 }));
    const sms = async () => (await rows()).find((x) => x.channel === "sms")!;
    expect(await dispatchDue(telephony, T0, LIVE)).toMatchObject({ retrying: 1 });
    expect(await sms()).toMatchObject({ state: "pending", attempts: 1, lastError: "provider_unavailable" });
    expect(await dispatchDue(telephony, after(10_000), LIVE)).toMatchObject({ sent: 0, retrying: 0 }); // not yet due
    expect(sent).toHaveLength(1);
    await dispatchDue(telephony, after(POLICY.backoffMs[0] + 1), LIVE);
    await dispatchDue(telephony, after(POLICY.backoffMs[0] + POLICY.backoffMs[1] + 2), LIVE);
    expect(sent).toHaveLength(3);
    expect(await sms()).toMatchObject({ state: "failed", attempts: 3, lastError: expect.stringContaining("after_3_attempts") });
  });

  it("a refused request (bad number, unverified trial number) is failed at once, not retried", async () => {
    const { elder } = await household();
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    const { telephony, sent } = twilioDouble(() => new Response(JSON.stringify({ code: 21608 }), { status: 400 }));
    await dispatchDue(telephony, T0, LIVE);
    await dispatchDue(telephony, after(200_000), LIVE);
    expect(sent).toHaveLength(1);
    expect((await rows()).find((x) => x.channel === "sms")).toMatchObject({ state: "failed", lastError: "provider_rejected" });
  });

  it("two schedulers at once send the same text once", async () => {
    const { elder } = await household();
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    const { telephony, sent } = twilioDouble(() => accepted());
    await Promise.all([dispatchDue(telephony, T0, LIVE), dispatchDue(telephony, T0, LIVE)]);
    expect(sent).toHaveLength(1);
  });

  it("without PUBLIC_BASE_URL a send can never become 'delivered': the evidence says why", async () => {
    const { elder } = await household();
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    const t = createTwilio({ accountSid: "AC", authToken: "t", from: "+15005550006", baseUrl: null, fetch: (async () => accepted()) as typeof fetch });
    await dispatchDue(t, T0, LIVE);
    expect((await rows()).find((x) => x.channel === "sms")).toMatchObject({ state: "provider_accepted", evidence: expect.stringContaining("cannot be confirmed") });
  });
});

describe("acknowledgement, escalation and the truth shown to people", () => {
  it("acknowledging is by a caregiver of this household only, stops queued messages, and is not 'help is coming'", async () => {
    const { elder, caregivers } = await household({ phones: ["+919876500001", "+919876500002"] });
    const { alertId } = await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    await expect(acknowledgeAlert(elder, alertId)).rejects.toMatchObject({ status: 403 });
    const other = await household();
    await expect(acknowledgeAlert(other.caregivers[0], alertId)).rejects.toMatchObject({ status: 404 }); // another household cannot even see it
    expect(await acknowledgeAlert(caregivers[1], alertId)).toEqual({ acknowledged: true });
    const [a] = await getDb().select().from(schema.alerts).where(eq(schema.alerts.id, alertId));
    expect(a).toMatchObject({ state: "acknowledged", acknowledgedBy: caregivers[1].userId });
    const smsRows = (await rows()).filter((x) => x.channel === "sms");
    expect(smsRows.every((x) => x.state === "failed" && x.lastError === "stopped_alert_already_handled")).toBe(true);
    const { telephony, sent } = twilioDouble(() => accepted());
    await dispatchDue(telephony, after(1000), LIVE);
    expect(sent).toHaveLength(0); // nothing is sent after someone has seen it
    expect((await elderAlertStatus(elder, "en-IN", after(2000)))?.text).toMatch(/does not mean help is on the way/i);
  });

  it("escalation: nobody answers, so one call at 2 minutes, calls to everyone at 5, and 'unreached' at 10; each step happens once", async () => {
    const { elder, caregivers } = await household({ phones: ["+919876500001", "+919876500002"] });
    const { alertId } = await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "spoken", urgentKind: "chest", now: T0 });
    await escalateDue(after(POLICY.callAfterMs - 1000));
    expect((await rows()).filter((x) => x.channel === "call")).toHaveLength(0);
    await escalateDue(after(POLICY.callAfterMs));
    await escalateDue(after(POLICY.callAfterMs + 5000)); // again: nothing new
    expect((await rows()).filter((x) => x.channel === "call")).toHaveLength(1);
    expect((await alertsRows())[0].state).toBe("escalated");
    await escalateDue(after(POLICY.allCallAfterMs));
    expect((await rows()).filter((x) => x.channel === "call")).toHaveLength(3); // the first caregiver again (not reached) plus the second
    await escalateDue(after(POLICY.unreachedAfterMs));
    await escalateDue(after(POLICY.unreachedAfterMs + 1000));
    const events = await getDb().select().from(schema.careEvents).where(eq(schema.careEvents.type, "alert.unreached"));
    expect(events).toHaveLength(1);
    expect((await caregiverAlerts((await household()).caregivers[0], after(POLICY.unreachedAfterMs)))).toEqual([]); // another household sees none of it
    expect((await caregiverAlerts(caregivers[0], after(POLICY.unreachedAfterMs)))[0]).toMatchObject({ id: alertId, unreached: true });
  });

  it("a call answered counts as delivered, a call not answered as failed, and pressing 1 acknowledges for that person", async () => {
    const { elder, caregivers } = await household({ phones: ["+919876500001"] });
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "spoken", urgentKind: "chest", now: T0 });
    await escalateDue(after(POLICY.callAfterMs));
    const { telephony, sent } = twilioDouble(() => accepted("CA1"));
    await dispatchDue(telephony, after(POLICY.callAfterMs), LIVE);
    const call = (await rows()).find((x) => x.channel === "call")!;
    expect(sent.find((s) => s.url.includes("/Calls.json"))?.form.get("Twiml")).toContain("Press 1");
    expect(call.state).toBe("provider_accepted");
    expect(await applyProviderReceipt(call.id, "ringing")).toBe(false);
    expect(await applyProviderReceipt(call.id, "in-progress")).toBe(true);
    expect((await rows()).find((x) => x.id === call.id)?.state).toBe("delivered");
    expect(await acknowledgeByKeypress(call.id)).toBe(true);
    expect((await alertsRows())[0]).toMatchObject({ state: "acknowledged", acknowledgedBy: caregivers[0].userId });
    expect((await rows()).find((x) => x.id === call.id)).toMatchObject({ state: "acknowledged", evidence: expect.stringContaining("keypress") });
  });

  it("an unanswered call is failed and stays visible", async () => {
    const { elder } = await household();
    await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "spoken", urgentKind: "chest", now: T0 });
    await escalateDue(after(POLICY.callAfterMs));
    await dispatchDue(twilioDouble(() => accepted("CA2")).telephony, after(POLICY.callAfterMs), LIVE);
    const call = (await rows()).find((x) => x.channel === "call")!;
    await applyProviderReceipt(call.id, "no-answer");
    expect((await rows()).find((x) => x.id === call.id)).toMatchObject({ state: "failed", lastError: "call_no_answer" });
  });

  it("an in-app notice is 'delivered' only when the caregiver's own screen reports it", async () => {
    const { elder, caregivers } = await household({ phones: [null, null] });
    const { alertId } = await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    await recordReceipt(caregivers[0], alertId);
    const byWho = async () => Object.fromEntries((await rows()).map((n) => [n.recipientUserId, n.state]));
    expect(await byWho()).toEqual({ [caregivers[0].userId]: "delivered", [caregivers[1].userId]: "pending" });
    const list = await caregiverAlerts(caregivers[1], after(5000));
    expect(list[0].deliveries.map((d) => `${d.recipient}:${d.state}`).sort()).toEqual(["Caregiver 1:delivered", "Caregiver 2:pending"]);
  });

  it("the elder sees the real state in words, and never a promise of help", async () => {
    const { elder, caregivers } = await household({ phones: [null] });
    const { alertId } = await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    const lines: string[] = [];
    lines.push((await elderAlertStatus(elder, "en-IN", after(1000)))!.text);
    await recordReceipt(caregivers[0], alertId);
    lines.push((await elderAlertStatus(elder, "en-IN", after(2000)))!.text);
    await acknowledgeAlert(caregivers[0], alertId);
    lines.push((await elderAlertStatus(elder, "te-IN", after(3000)))!.text);
    expect(lines[0]).toMatch(/don't know yet whether it arrived/i);
    expect(lines[1]).toMatch(/reached your family's phone, but nobody has seen it/i);
    expect(lines[2]).toContain("112");
    for (const l of lines) expect(l).not.toMatch(/help is (coming|on the way)(?!\.)|you are safe|don't worry/i);
  });

  it("the elder can close a false alarm; queued messages stop and the family still sees it was raised", async () => {
    const { elder, caregivers } = await household();
    const { alertId } = await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
    await closeAlertByElder(elder, alertId);
    expect((await rows()).filter((x) => x.channel === "sms").every((x) => x.lastError === "stopped_elder_closed_alert")).toBe(true);
    expect((await caregiverAlerts(caregivers[0], after(1000)))[0].state).toBe("closed");
  });

  it("household isolation: another household's caregivers see none of this", async () => {
    const a = await household();
    await raiseAlert({ householdId: a.elder.householdId, elderId: a.elder.userId, source: "sos_button", now: T0 });
    const b = await household();
    expect(await caregiverAlerts(b.caregivers[0], after(1000))).toEqual([]);
    expect(await elderAlertStatus(b.elder, "en-IN", after(1000))).toBeNull();
  });

  it("phone numbers must be international format", () => {
    expect(E164.test("+919876543210")).toBe(true);
    for (const bad of ["9876543210", "+0123", "+91 98765", "call me"]) expect(E164.test(bad)).toBe(false);
  });
});
