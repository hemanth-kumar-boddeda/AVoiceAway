import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { caregiverAlerts, dispatchDue, elderAlertStatus, emergencyRecipients, raiseAlert } from "@/server/alerts/service";
import type { Telephony } from "@/server/alerts/telephony";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { hasActiveConsent, requireCareRecordAccess, setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { markPresenterHousehold } from "@/server/presenter";
import { ProviderError } from "@/server/providers/types";
import { withCleanDatabase } from "./helpers";

// v6 emergency decision: routine family-sharing consent and an explicit SOS tap are independent. The SOS tap authorises ONE notice to
// the paired family accounts and nothing else. Telephony here is a test double: no text, call or notification leaves this machine.
withCleanDatabase();

const T0 = new Date("2026-12-10T04:00:00Z");
const LIVE = { PRESENTER_TOKEN: "synthetic-presenter-token-for-tests-000001", TELEPHONY_ALLOW_SYNTHETIC: "1", TELEPHONY_AUTHORIZED_NUMBERS: "+919876500001" };

async function house(opts: { consent: boolean; caregiver?: boolean }) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const caregiver = (await resolveSession(demo.token))!;
  await markPresenterHousehold(caregiver.householdId);
  await getDb().update(schema.users).set({ phone: "+919876500001", displayName: "Asha" }).where(eq(schema.users.id, caregiver.userId));
  const { code } = await createInvite(caregiver, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  if (opts.consent) await setConsent(elder, true);
  if (opts.caregiver === false) await getDb().delete(schema.users).where(eq(schema.users.id, caregiver.userId)); // household with nobody paired
  return { caregiver, elder };
}
const sos = (e: { householdId: string; userId: string }) => raiseAlert({ householdId: e.householdId, elderId: e.userId, source: "sos_button", now: T0 });
const notes = () => getDb().select().from(schema.notifications);
const consentRows = (householdId: string) => getDb().select().from(schema.consents).where(eq(schema.consents.householdId, householdId));
const sent: string[] = [];
const fake = (fail?: boolean): Telephony => ({ configured: true, receipts: false, send: async (i) => { if (fail) throw new ProviderError("twilio", "rejected", "x"); sent.push(i.text); return { providerRef: "SMfake" }; } });

describe("SOS tap authorises a one-time emergency notice, independent of routine sharing", () => {
  it("consent enabled: family is notified (in-app + text) as before", async () => {
    const { elder, caregiver } = await house({ consent: true });
    const r = await sos(elder);
    expect(r).toMatchObject({ duplicate: false, familyAlerted: true });
    expect((await notes()).map((n) => n.channel).sort()).toEqual(["in_app", "sms"]);
    expect((await caregiverAlerts(caregiver, T0)).map((a) => a.id)).toEqual([r.alertId]);
  });

  it("consent withdrawn: the tap still notifies the paired family, once, and routine sharing stays withdrawn", async () => {
    const { elder, caregiver } = await house({ consent: true });
    await setConsent(elder, false);
    const before = await consentRows(elder.householdId);
    const r = await sos(elder);
    expect(r).toMatchObject({ duplicate: false, familyAlerted: true });
    expect((await notes()).every((n) => n.recipientUserId === caregiver.userId && n.kind === "alert" && n.level === 0)).toBe(true);
    expect((await notes()).some((n) => n.channel === "call")).toBe(false); // one-time: no escalation calls without routine consent
    expect(await hasActiveConsent(elder.householdId)).toBe(false); // not restored
    expect(await consentRows(elder.householdId)).toEqual(before); // not modified
    await expect(requireCareRecordAccess(caregiver)).rejects.toMatchObject({ status: 403 }); // care records still closed
    const [ev] = (await getDb().select().from(schema.careEvents).where(eq(schema.careEvents.type, "alert.raised")));
    expect(ev.payload).toMatchObject({ basis: "sos_one_time", familyAlerted: true });
  });

  it("never consented: SOS still reaches the paired family; the alert holds only the category-free emergency, no care data", async () => {
    const { elder, caregiver } = await house({ consent: false });
    const r = await sos(elder);
    expect(r.familyAlerted).toBe(true);
    const seen = await caregiverAlerts(caregiver, T0);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ source: "sos_button", urgentKind: null });
    expect(Object.keys(seen[0]).sort()).toEqual(["acknowledgedAt", "acknowledgedBy", "createdAt", "deliveries", "id", "source", "state", "uncertain", "unreached", "urgentKind"]);
    expect(await hasActiveConsent(elder.householdId)).toBe(false);
  });

  it("the words sent say only that urgent help was asked for: no conversation, medicine or condition", async () => {
    const { elder } = await house({ consent: false });
    await sos(elder);
    sent.length = 0;
    await dispatchDue(fake(), T0, LIVE);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/urgent help/);
    expect(sent[0]).not.toMatch(/medic|tablet|pill|chest|breath|said|conversation/i);
  });

  it("the elder is shown who will be told, by name", async () => {
    const { elder } = await house({ consent: false });
    expect(await emergencyRecipients(elder.householdId)).toEqual(["Asha"]);
  });

  it("a spoken emergency without routine consent is still NOT passed to family (nobody told the elder who would hear)", async () => {
    const { elder } = await house({ consent: false });
    const r = await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "spoken", urgentKind: "chest", now: T0 });
    expect(r.familyAlerted).toBe(false);
    expect(await notes()).toHaveLength(0);
  });

  it("no emergency contacts: nothing is queued, the record says so, and the elder is told to call 112", async () => {
    const { elder } = await house({ consent: true, caregiver: false });
    const r = await sos(elder);
    expect(r.familyAlerted).toBe(false);
    expect(await notes()).toHaveLength(0);
    const status = await elderAlertStatus(elder, "en-IN", T0);
    expect(status?.text).toMatch(/could not send an alert to your family.*112/i);
    expect(await emergencyRecipients(elder.householdId)).toEqual([]);
  });

  it("duplicate SOS (retry, double tap): one alert, no second notification, and the retry reports what was really queued", async () => {
    const { elder } = await house({ consent: false });
    const first = await sos(elder);
    const again = await sos(elder);
    const third = await sos(elder);
    expect(again).toMatchObject({ alertId: first.alertId, duplicate: true, familyAlerted: true });
    expect(third.alertId).toBe(first.alertId);
    expect(await notes()).toHaveLength(2); // in_app + sms, once
    expect(await getDb().select().from(schema.alerts)).toHaveLength(1);
    sent.length = 0;
    await dispatchDue(fake(), T0, LIVE);
    await dispatchDue(fake(), T0, LIVE);
    expect(sent).toHaveLength(1); // the text goes out once
  });

  it("duplicate SOS with no family paired reports the truth (familyAlerted false), not the consent state", async () => {
    const { elder } = await house({ consent: true, caregiver: false });
    await sos(elder);
    expect(await sos(elder)).toMatchObject({ duplicate: true, familyAlerted: false });
  });

  it("failed delivery is recorded as failed with the reason, and the elder is not told the family was reached", async () => {
    const { elder, caregiver } = await house({ consent: false });
    await sos(elder);
    await dispatchDue(fake(true), T0, LIVE);
    const sms = (await notes()).find((n) => n.channel === "sms")!;
    expect(sms).toMatchObject({ state: "failed", lastError: "provider_rejected" });
    const view = (await caregiverAlerts(caregiver, T0))[0];
    expect(view.deliveries.find((d) => d.channel === "sms")).toMatchObject({ state: "failed" });
    const status = await elderAlertStatus(elder, "en-IN", T0);
    expect(status?.text).not.toMatch(/reached|seen/i);
    expect(status?.text).toMatch(/112/);
  });

  it("routine sharing permissions are unchanged by an SOS: hidden categories stay hidden, consent rows are byte-identical", async () => {
    const { elder } = await house({ consent: true });
    await setConsent(elder, false);
    const before = JSON.stringify(await consentRows(elder.householdId));
    await sos(elder);
    expect(JSON.stringify(await consentRows(elder.householdId))).toBe(before);
    expect(await hasActiveConsent(elder.householdId)).toBe(false);
  });
});
