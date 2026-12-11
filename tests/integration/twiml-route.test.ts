import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/telephony/twiml/route";
import { acknowledgeByKeypress, callTwimlFor, escalateDue, POLICY, raiseAlert } from "@/server/alerts/service";
import { twilioSignature, twimlToken } from "@/server/alerts/telephony";
import { POST as GATHER } from "@/app/api/telephony/gather/route";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { markPresenterHousehold } from "@/server/presenter";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Phase 7: trial Twilio accounts refuse inline TwiML, so the call carries a URL. That URL must serve the alert words only to
// Twilio (signature), only for our own call notifications (scoped id), and never another household's data.
const T0 = new Date("2026-11-28T04:00:00Z");
const BASE = "https://avoiceaway.example";
const TOKEN = "test-token";
const saved = { t: process.env.TWILIO_AUTH_TOKEN, b: process.env.PUBLIC_BASE_URL, p: process.env.PRESENTER_TOKEN, s: process.env.TELEPHONY_ALLOW_SYNTHETIC };
beforeEach(() => {
  process.env.TWILIO_AUTH_TOKEN = TOKEN;
  process.env.PUBLIC_BASE_URL = BASE;
  // Call words are served only for a presenter-started household that may still ring (finale hardening).
  process.env.PRESENTER_TOKEN = "synthetic-presenter-token-for-tests-000001";
  process.env.TELEPHONY_ALLOW_SYNTHETIC = "1";
});
afterEach(() => {
  for (const [k, v] of [["TWILIO_AUTH_TOKEN", saved.t], ["PUBLIC_BASE_URL", saved.b], ["PRESENTER_TOKEN", saved.p], ["TELEPHONY_ALLOW_SYNTHETIC", saved.s]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

async function household(elderName: string) {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
  const cg = (await resolveSession(demo.token))!;
  await markPresenterHousehold(cg.householdId);
  const { code } = await createInvite(cg, "elder");
  const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
  await setConsent(elder, true);
  await getDb().update(schema.users).set({ phone: "+919876500001" }).where(eq(schema.users.id, cg.userId));
  await getDb().update(schema.users).set({ displayName: elderName }).where(eq(schema.users.id, elder.userId));
  return { elder, cg };
}
async function withCall(elderName = "Amma", opts: { uncertain?: boolean } = {}) {
  const h = await household(elderName);
  await raiseAlert({ householdId: h.elder.householdId, elderId: h.elder.userId, source: "sos_button", uncertain: opts.uncertain, now: T0 });
  await escalateDue(new Date(T0.getTime() + POLICY.callAfterMs));
  const rows = await getDb().select().from(schema.notifications).where(eq(schema.notifications.householdId, h.elder.householdId));
  return { ...h, call: rows.find((n) => n.channel === "call")!, rows };
}
const form = { "content-type": "application/x-www-form-urlencoded" };
const ctx = { params: Promise.resolve({}) };
type Opts = { sigFor?: string; token?: string; t?: string | null; signed?: boolean; path?: string };
/** A request as Twilio would make it: the URL carries a per-call token; a signature is added unless `signed: false` (a trial account sent none). */
function twilio(n: string, o: Opts = {}) {
  const params = { CallSid: "CA1", CallStatus: "in-progress", Digits: "1" };
  const path = o.path ?? "twiml";
  const t = o.t === undefined ? twimlToken(TOKEN, n) : o.t;
  const q = `n=${n}${t ? `&t=${t}` : ""}`;
  const headers: Record<string, string> = { ...form };
  if (o.signed !== false) headers["x-twilio-signature"] = twilioSignature(o.token ?? TOKEN, `${BASE}/api/telephony/${path}?${o.sigFor ? `n=${o.sigFor}${t ? `&t=${t}` : ""}` : q}`, params);
  return new NextRequest(`http://localhost:3000/api/telephony/${path}?${q}`, { method: "POST", body: new URLSearchParams(params), headers });
}
const signed = (n: string, o: Opts = {}) => twilio(n, o);

describe("POST /api/telephony/twiml", () => {
  it("serves the spoken alert with the press-1 prompt to a correctly signed request", async () => {
    const { call } = await withCall();
    const res = await POST(signed(call.id), ctx);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/xml");
    const xml = await res.text();
    expect(xml).toContain("Amma");
    expect(xml).toContain("Press 1");
    expect(xml).toContain(`/api/telephony/gather?n=${call.id}`);
    expect(xml).not.toMatch(/help is (coming|on the way)/i);
  });

  it("accepts a request Twilio did not sign (trial account) only with this call's token", async () => {
    const { call } = await withCall();
    expect((await POST(signed(call.id, { signed: false }), ctx)).status).toBe(200);
    expect((await POST(signed(call.id, { signed: false, t: null }), ctx)).status).toBe(403);
    expect((await POST(signed(call.id, { signed: false, t: "x".repeat(32) }), ctx)).status).toBe(403);
  });

  it("a token made for another notification does not open this one (scoped id)", async () => {
    const a = await withCall("Amma");
    const b = await withCall("Bhaskar");
    const res = await POST(signed(a.call.id, { signed: false, t: twimlToken(TOKEN, b.call.id) }), ctx);
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain("Amma");
  });

  it("a token made with another secret is refused", async () => {
    const { call } = await withCall();
    expect((await POST(signed(call.id, { signed: false, t: twimlToken("some-other-token", call.id) }), ctx)).status).toBe(403);
  });

  it("when a signature IS sent it must be right: wrong key or made for another URL is refused (403) even with a valid token", async () => {
    const { call } = await withCall();
    const other = "22222222-2222-4222-8222-222222222222";
    const wrongUrl = await POST(signed(call.id, { sigFor: other }), ctx);
    expect(wrongUrl.status).toBe(403);
    expect(await wrongUrl.text()).not.toContain("Amma");
    expect((await POST(signed(call.id, { token: "some-other-token" }), ctx)).status).toBe(403);
  });

  it("is closed (503) when the public address is not set", async () => {
    const { call } = await withCall();
    delete process.env.PUBLIC_BASE_URL;
    expect((await POST(signed(call.id), ctx)).status).toBe(503);
  });

  it("404s for a malformed id, an unknown id and an in-app id, even when correctly signed", async () => {
    const { rows } = await withCall();
    const inApp = rows.find((n) => n.channel === "in_app")!;
    for (const n of ["not-a-uuid", "33333333-3333-4333-8333-333333333333", inApp.id]) expect((await POST(signed(n), ctx)).status).toBe(404);
  });

  it("household isolation: a call id yields only its own household's words", async () => {
    const a = await withCall("Amma");
    const b = await withCall("Bhaskar");
    const xmlA = await (await POST(signed(a.call.id), ctx)).text();
    expect(xmlA).toContain("Amma");
    expect(xmlA).not.toContain("Bhaskar");
    expect(await callTwimlFor(b.call.id, BASE, TOKEN)).toContain("Bhaskar");
  });

  it("an uncertain alert is spoken as unclear, never as a confirmed emergency", async () => {
    const { call } = await withCall("Amma", { uncertain: true });
    expect(await callTwimlFor(call.id, BASE, TOKEN)).toMatch(/unclear|not sure/i);
  });

  it("after the alert is handled the call says so and offers no key to press", async () => {
    const { call } = await withCall();
    expect(await acknowledgeByKeypress(call.id)).toBe(true);
    const xml = (await callTwimlFor(call.id, BASE, TOKEN))!;
    expect(xml).toContain("already been handled");
    expect(xml).not.toContain("Gather");
  });

  it("press 1 on the gather URL: signed or token-only acknowledges; no token and no signature does not", async () => {
    const { call } = await withCall();
    expect((await GATHER(signed(call.id, { path: "gather", signed: false, t: null }), ctx)).status).toBe(403);
    expect((await GATHER(signed(call.id, { path: "gather", signed: false, t: "x".repeat(32) }), ctx)).status).toBe(403);
    expect((await GATHER(signed(call.id, { path: "gather", sigFor: "22222222-2222-4222-8222-222222222222" }), ctx)).status).toBe(403);
    expect((await getDb().select().from(schema.alerts))[0].state).not.toBe("acknowledged");
    const ok = await GATHER(signed(call.id, { path: "gather", signed: false }), ctx);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain("This does not call emergency services");
    expect((await getDb().select().from(schema.alerts))[0].state).toBe("acknowledged");
  });

  it("the gather URL inside the spoken TwiML carries the same scoped token", async () => {
    const { call } = await withCall();
    expect(await callTwimlFor(call.id, BASE, TOKEN)).toContain(`gather?n=${call.id}&amp;t=${twimlToken(TOKEN, call.id)}`);
  });

  it("a notification that failed serves nothing", async () => {
    const { call } = await withCall();
    await getDb().update(schema.notifications).set({ state: "failed" }).where(eq(schema.notifications.id, call.id));
    expect(await callTwimlFor(call.id, BASE, TOKEN)).toBeNull();
  });
});
