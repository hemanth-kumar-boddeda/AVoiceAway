import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { acknowledgeAlert, authorizedNumbers, callAudioFor, callTwimlFor, caregiverAlerts, dispatchDue, escalateDue, POLICY, raiseAlert, recordReceipt, telephonyAllowed } from "@/server/alerts/service";
import { createTwilio } from "@/server/alerts/telephony";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { startPairing } from "@/server/experience";
import { markPresenterHousehold } from "@/server/presenter";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Finale hardening, item 3: a real phone may ring only for a household the authenticated presenter started, only to a number the
// owner verified (TELEPHONY_AUTHORIZED_NUMBERS), and every gap fails closed. In-app alerts and acknowledgement never depend on it.
// All numbers are fictitious and Twilio is a test double: nothing here reaches a network or a phone.
const T0 = new Date("2026-12-13T05:00:00Z");
const OWNER = "+919876500001";
const ENV = { PRESENTER_TOKEN: "synthetic-presenter-token-for-tests-000001", TELEPHONY_ALLOW_SYNTHETIC: "1", TELEPHONY_AUTHORIZED_NUMBERS: OWNER };

function twilioDouble() {
  const to: string[] = [];
  const telephony = createTwilio({ accountSid: "ACtest", authToken: "tok", from: "+15005550006", baseUrl: "https://avoiceaway.example", fetch: (async (_u: unknown, init?: RequestInit) => (to.push(String(new URLSearchParams(String(init?.body)).get("To"))), new Response(JSON.stringify({ sid: "SM1" }), { status: 201 }))) as typeof fetch });
  return { telephony, to };
}

async function household(opts: { presenter: boolean; phone?: string }) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const cg = (await resolveSession(demo.token))!;
  if (opts.presenter) await markPresenterHousehold(cg.householdId);
  const { code } = await createInvite(cg, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await setConsent(elder, true);
  await getDb().update(schema.users).set({ phone: opts.phone ?? OWNER }).where(eq(schema.users.id, cg.userId));
  await raiseAlert({ householdId: elder.householdId, elderId: elder.userId, source: "sos_button", now: T0 });
  return { elder, cg };
}
const notesOf = (householdId: string) => getDb().select().from(schema.notifications).where(eq(schema.notifications.householdId, householdId));
const sms = async (householdId: string) => (await notesOf(householdId)).find((n) => n.channel === "sms")!;

describe("real phone calls are presenter-only", () => {
  it("a public synthetic household never rings, even with synthetic calling on and its caregiver typing the owner's number", async () => {
    const pub = await household({ presenter: false });
    const { telephony, to } = twilioDouble();
    await dispatchDue(telephony, T0, ENV);
    expect(to).toEqual([]);
    expect(await sms(pub.elder.householdId)).toMatchObject({ state: "failed", lastError: "blocked_not_presenter_household" });
    expect(await telephonyAllowed(getDb(), pub.elder.householdId, ENV)).toBe(false);
  });

  it("the presenter's household rings the verified number, and only that household", async () => {
    const pub = await household({ presenter: false });
    const mine = await household({ presenter: true });
    const { telephony, to } = twilioDouble();
    await dispatchDue(telephony, T0, ENV);
    expect(to).toEqual([OWNER]);
    expect(await sms(mine.elder.householdId)).toMatchObject({ state: "provider_accepted" });
    expect(await sms(pub.elder.householdId)).toMatchObject({ state: "failed" });
  });

  it("fails closed: no presenter access configured, no verified list, or a number not on it means no call", async () => {
    const a = await household({ presenter: true });
    const { telephony, to } = twilioDouble();
    await dispatchDue(telephony, T0, { ...ENV, PRESENTER_TOKEN: "" });
    expect(await sms(a.elder.householdId)).toMatchObject({ state: "failed", lastError: "blocked_not_presenter_household" });

    const b = await household({ presenter: true });
    await dispatchDue(telephony, T0, { ...ENV, TELEPHONY_AUTHORIZED_NUMBERS: "" });
    expect(await sms(b.elder.householdId)).toMatchObject({ state: "failed", lastError: "number_not_authorized" });

    const c = await household({ presenter: true, phone: "+919876511111" });
    await dispatchDue(telephony, T0, ENV);
    expect(await sms(c.elder.householdId)).toMatchObject({ state: "failed", lastError: "number_not_authorized" });

    const d = await household({ presenter: true });
    await dispatchDue(telephony, T0, { ...ENV, TELEPHONY_ALLOW_SYNTHETIC: "" });
    expect(await sms(d.elder.householdId)).toMatchObject({ state: "failed", lastError: "blocked_synthetic_household" });
    expect(to).toEqual([]);
  });

  it("only well-formed E.164 entries on the verified list count", () => {
    expect(authorizedNumbers({ TELEPHONY_AUTHORIZED_NUMBERS: " +919876500001 , 98765, +1, ,+15005550006" })).toEqual(["+919876500001", "+15005550006"]);
    expect(authorizedNumbers({})).toEqual([]);
  });

  it("call words and call audio are refused for a household that may not ring", async () => {
    const pub = await household({ presenter: false });
    await escalateDue(new Date(T0.getTime() + POLICY.callAfterMs));
    const call = (await notesOf(pub.elder.householdId)).find((n) => n.channel === "call");
    expect(call).toBeDefined();
    const saved = { p: process.env.PRESENTER_TOKEN, s: process.env.TELEPHONY_ALLOW_SYNTHETIC };
    Object.assign(process.env, { PRESENTER_TOKEN: ENV.PRESENTER_TOKEN, TELEPHONY_ALLOW_SYNTHETIC: "1" });
    try {
      expect(await callTwimlFor(call!.id, "https://avoiceaway.example", "tok")).toBeNull();
      expect(await callAudioFor(call!.id)).toBeNull();
    } finally {
      for (const [k, v] of [["PRESENTER_TOKEN", saved.p], ["TELEPHONY_ALLOW_SYNTHETIC", saved.s]] as const) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  it("in-app alerts, receipts and acknowledgement still work for a public household with calls blocked", async () => {
    const pub = await household({ presenter: false });
    await dispatchDue(twilioDouble().telephony, T0, ENV);
    const [alert] = await caregiverAlerts(pub.cg);
    expect(alert).toBeDefined();
    await recordReceipt(pub.cg, alert.id);
    expect((await notesOf(pub.elder.householdId)).find((n) => n.channel === "in_app")).toMatchObject({ state: "delivered" });
    expect(await acknowledgeAlert(pub.cg, alert.id)).toEqual({ acknowledged: true });
  });

  it("a public pairing never receives the owner's number; a presenter pairing does", async () => {
    const saved = { p: process.env.PRESENTER_TOKEN, n: process.env.TELEPHONY_AUTHORIZED_NUMBERS };
    Object.assign(process.env, { PRESENTER_TOKEN: ENV.PRESENTER_TOKEN, TELEPHONY_AUTHORIZED_NUMBERS: OWNER });
    try {
      const pub = (await resolveSession((await startPairing("t")).caregiverToken))!;
      const mine = (await resolveSession((await startPairing("t", { presenter: true })).caregiverToken))!;
      const phone = async (id: string) => (await getDb().select({ p: schema.users.phone }).from(schema.users).where(eq(schema.users.id, id)))[0].p;
      expect(await phone(pub.userId)).toBeNull();
      expect(await phone(mine.userId)).toBe(OWNER);
      // Presenter flag without presenter access configured does nothing.
      delete process.env.PRESENTER_TOKEN;
      const off = (await resolveSession((await startPairing("t", { presenter: true })).caregiverToken))!;
      expect(await phone(off.userId)).toBeNull();
    } finally {
      for (const [k, v] of [["PRESENTER_TOKEN", saved.p], ["TELEPHONY_AUTHORIZED_NUMBERS", saved.n]] as const) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});
