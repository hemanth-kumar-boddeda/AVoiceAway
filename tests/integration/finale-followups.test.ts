import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as DEMO } from "@/app/api/demo/route";
import { GET as EMERGENCY_AUDIO } from "@/app/api/voice/emergency-audio/route";
import { dispatchDue, escalateDue, POLICY, raiseAlert } from "@/server/alerts/service";
import { createTwilio } from "@/server/alerts/telephony";
import { laneCookie, SESSION_COOKIE } from "@/server/auth/cookies";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession } from "@/server/auth/sessions";
import { CARE_SHARING_CONSENT, hasActiveConsent, setConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { route } from "@/server/http";
import { issuePresenterCookie, markPresenterHousehold, PRESENTER_COOKIE } from "@/server/presenter";
import { chargeStt, type SpeechBudget } from "@/server/voice/budget";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

// Batch B, item 7: follow-up checks on the Batch A changes. Synthetic data; Twilio is a test double; no provider is called.
const PT = "synthetic-presenter-token-for-tests-000001";
const ENV = { PRESENTER_TOKEN: PT, TELEPHONY_ALLOW_SYNTHETIC: "1", TELEPHONY_AUTHORIZED_NUMBERS: "+919876500001" };
const ORIGIN = "http://avoiceaway.test";
const saved = { p: process.env.PRESENTER_TOKEN, c: process.env.CLIENT_IP_SOURCE };
afterEach(() => {
  if (saved.p === undefined) delete process.env.PRESENTER_TOKEN;
  else process.env.PRESENTER_TOKEN = saved.p;
  if (saved.c === undefined) delete process.env.CLIENT_IP_SOURCE;
  else process.env.CLIENT_IP_SOURCE = saved.c;
  vi.restoreAllMocks();
});

describe("presenter reserve across the daily and the 30-day window", () => {
  const B: SpeechBudget = { sttSecondsPerDay: 100, sttSecondsTotal: 150, ttsCharsPerDay: 1000, ttsCharsTotal: 1500, presenterSttSecondsReserve: 30, presenterTtsCharsReserve: 0 };
  const refused = (p: Promise<unknown>) => p.then(() => false, () => true);
  const nextDay = () => getDb().execute(sql`update rate_limits set window_start = window_start - interval '25 hours' where key like 'speech:%:day'`);

  it("a new day resets the daily allowance, but the public 30-day allowance (total minus reserve) still holds", async () => {
    await chargeStt(70, B, "public"); // public daily allowance (100 - 30) used up
    expect(await refused(chargeStt(1, B, "public"))).toBe(true);
    await nextDay();
    await chargeStt(50, B, "public"); // public 30-day allowance is 150 - 30 = 120: 70 + 50
    expect(await refused(chargeStt(1, B, "public"))).toBe(true);
    // The reserve is intact for the presenter on day two, and the overall 30-day cap still stops everyone.
    await chargeStt(30, B, "presenter");
    expect(await refused(chargeStt(1, B, "presenter"))).toBe(true);
  });
});

describe("SMS and phone calls follow the same presenter and verified-number rules", () => {
  function twilio() {
    const sent: { channel: string; to: string }[] = [];
    const telephony = createTwilio({
      accountSid: "ACtest",
      authToken: "tok",
      from: "+15005550006",
      baseUrl: "https://avoiceaway.example",
      fetch: (async (url: string, init?: RequestInit) => {
        const p = new URLSearchParams(String(init?.body));
        sent.push({ channel: String(url).includes("/Calls") ? "call" : "sms", to: String(p.get("To")) });
        return new Response(JSON.stringify({ sid: "SM1" }), { status: 201 });
      }) as unknown as typeof fetch,
    });
    return { telephony, sent };
  }
  async function household(presenter: boolean, phone = ENV.TELEPHONY_AUTHORIZED_NUMBERS) {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
    const cg = (await resolveSession(demo.token))!;
    if (presenter) await markPresenterHousehold(cg.householdId);
    const { code } = await createInvite(cg, "elder");
    const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
    await setConsent(elder, true);
    await getDb().update(schema.users).set({ phone }).where(eq(schema.users.id, cg.userId));
    return elder;
  }
  const T0 = new Date("2026-12-13T05:00:00Z");
  const T1 = new Date(T0.getTime() + POLICY.callAfterMs + 1000);
  const state = async (householdId: string, channel: string) => (await getDb().select().from(schema.notifications).where(eq(schema.notifications.householdId, householdId))).find((n) => n.channel === channel);

  it("public household: neither the text nor the escalated call is sent; presenter household: both go only to the verified number", async () => {
    const pub = await household(false);
    const mine = await household(true);
    const other = await household(true, "+919876522222"); // presenter household, but not a verified number
    for (const e of [pub, mine, other]) await raiseAlert({ householdId: e.householdId, elderId: e.userId, source: "sos_button", now: T0 });
    const { telephony, sent } = twilio();
    await dispatchDue(telephony, T0, ENV);
    await escalateDue(T1);
    await dispatchDue(telephony, T1, ENV);
    expect(sent.map((s) => s.to)).toEqual([ENV.TELEPHONY_AUTHORIZED_NUMBERS, ENV.TELEPHONY_AUTHORIZED_NUMBERS]);
    expect(sent.map((s) => s.channel).sort()).toEqual(["call", "sms"]);
    for (const ch of ["sms", "call"]) {
      expect(await state(pub.householdId, ch)).toMatchObject({ state: "failed", lastError: "blocked_not_presenter_household" });
      expect(await state(other.householdId, ch)).toMatchObject({ state: "failed", lastError: "number_not_authorized" });
      expect(await state(mine.householdId, ch)).toMatchObject({ state: "provider_accepted" });
    }
  });
});

describe("consent given under the previous wording", () => {
  it("still counts as active today and is told apart by its recorded text version (re-consent is a policy decision)", async () => {
    const demo = await createSyntheticDemoHousehold({ deviceLabel: "t" });
    const cg = (await resolveSession(demo.token))!;
    const { code } = await createInvite(cg, "elder");
    const elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "phone" })).token))!;
    await getDb().insert(schema.consents).values({ householdId: elder.householdId, elderId: elder.userId, kind: CARE_SHARING_CONSENT.kind, textVersion: "2026-11-29.v2" });
    expect(await hasActiveConsent(elder.householdId)).toBe(true);
    const rows = await getDb().select({ v: schema.consents.textVersion }).from(schema.consents).where(eq(schema.consents.householdId, elder.householdId));
    expect(rows.map((r) => r.v)).toEqual(["2026-11-29.v2"]);
    expect(CARE_SHARING_CONSENT.textVersion).not.toBe("2026-11-29.v2");
  });
});

describe("shared per-network limits while no client IP source is trusted", () => {
  const demo = (cookie?: string, xff?: string) =>
    DEMO(new NextRequest(`${ORIGIN}/api/demo`, { method: "POST", headers: { origin: ORIGIN, host: "avoiceaway.test", ...(cookie ? { cookie } : {}), ...(xff ? { "x-forwarded-for": xff } : {}) } }), {});

  it("all visitors share one bucket (spoofing does not help), and the signed-in presenter is not locked out by them", async () => {
    delete process.env.CLIENT_IP_SOURCE;
    process.env.PRESENTER_TOKEN = PT;
    for (let i = 0; i < 10; i++) expect((await demo(undefined, `10.0.0.${i}`)).status).toBe(201);
    expect((await demo(undefined, "10.9.9.9")).status).toBe(429);
    expect((await demo(`${PRESENTER_COOKIE}=${issuePresenterCookie()}`)).status).toBe(201);
    expect((await demo(`${PRESENTER_COOKIE}=forged`)).status).toBe(429);
  });
});

describe("stored emergency audio route", () => {
  it("is for the elder only, and with no approved recording answers 404 without generating anything", async () => {
    const d = await createSyntheticDemoHousehold({ deviceLabel: "t" });
    const cg = (await resolveSession(d.token))!;
    const { code } = await createInvite(cg, "elder");
    const elderToken = (await redeemInvite({ code, deviceLabel: "phone" })).token;
    const get = (cookie?: string, lane = "elder") => EMERGENCY_AUDIO(new NextRequest(`${ORIGIN}/api/voice/emergency-audio?lang=te-IN`, { headers: { ...(cookie ? { cookie } : {}), referer: `${ORIGIN}/${lane}` } }), {});
    expect((await get()).status).toBe(401);
    expect((await get(`${laneCookie("caregiver")}=${d.token}; ${SESSION_COOKIE}=${d.token}`, "caregiver")).status).toBe(403);
    const res = await get(`${laneCookie("elder")}=${elderToken}; ${SESSION_COOKIE}=${elderToken}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: "no_recording" } });
  });
});

describe("API error logging", () => {
  it("logs one structured line without the query string or the error's private text", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "error").mockImplementation((l: string) => void lines.push(l));
    const h = route(async () => {
      throw new Error("lookup failed for +919876500001 and 'chest pain'");
    });
    const res = await h(new NextRequest(`${ORIGIN}/api/care/drafts/6f1c2b9e-1d2a-4c3b-8a7e-0b1c2d3e4f50?token=abc123`), {});
    expect(res.status).toBe(500);
    expect(lines).toHaveLength(1);
    const obj = JSON.parse(lines[0]);
    expect(obj).toMatchObject({ level: "error", event: "api.error", method: "GET", route: "/api/care/drafts/:id", status: 500 });
    for (const bad of ["abc123", "9876500001", "chest pain", "token"]) expect(lines[0]).not.toContain(bad);
  });
});
