import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DELETE, GET, POST } from "@/app/api/presenter/session/route";
import { GET as PROXY } from "@/app/api/presenter/proxy-check/route";
import { POST as START } from "@/app/api/experience/start/route";
import { PRESENTER_COOKIE } from "@/server/presenter";
import { getDb, schema } from "@/server/db";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const SECRET = "q".repeat(24) + "-synthetic-presenter"; // synthetic secret for tests only
const ORIGIN = "http://avoiceaway.test";
const keys = ["PRESENTER_TOKEN", "TELEPHONY_AUTHORIZED_NUMBERS", "CLIENT_IP_SOURCE"] as const;
const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
beforeEach(() => {
  process.env.PRESENTER_TOKEN = SECRET;
  process.env.TELEPHONY_AUTHORIZED_NUMBERS = "+919876500001";
  delete process.env.CLIENT_IP_SOURCE;
});
afterEach(() => {
  for (const k of keys) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const post = (body: unknown, headers: Record<string, string> = {}) => POST(new NextRequest(`${ORIGIN}/api/presenter/session`, { method: "POST", body: JSON.stringify(body), headers: { origin: ORIGIN, host: "avoiceaway.test", "content-type": "application/json", ...headers } }), {});
const cookieOf = (res: Response) => /avoiceaway_presenter=([^;]*)/.exec(res.headers.get("set-cookie") ?? "")?.[1] ?? null;

describe("presenter sign-in", () => {
  it("does not exist when presenter access is not configured", async () => {
    delete process.env.PRESENTER_TOKEN;
    expect((await post({ token: SECRET })).status).toBe(404);
    expect(await (await GET(new NextRequest(`${ORIGIN}/api/presenter/session`), {})).json()).toEqual({ configured: false, presenter: false });
  });

  it("a wrong secret gets no cookie; the right one gets an httpOnly, SameSite=Strict cookie that holds no secret", async () => {
    const bad = await post({ token: "guess" });
    expect(bad.status).toBe(403);
    expect(cookieOf(bad)).toBeNull();
    const ok = await post({ token: SECRET });
    expect(ok.status).toBe(200);
    const sc = ok.headers.get("set-cookie")!;
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/SameSite=Strict/i);
    expect(sc).not.toContain(SECRET);
    const status = await (await GET(new NextRequest(`${ORIGIN}/api/presenter/session`, { headers: { cookie: `${PRESENTER_COOKIE}=${cookieOf(ok)}` } }), {})).json();
    expect(status).toEqual({ configured: true, presenter: true });
  });

  it("refuses cross-site sign-in attempts", async () => {
    expect((await post({ token: SECRET }, { origin: "https://evil.example" })).status).toBe(403);
  });

  it("limits guessing, and spoofed X-Forwarded-For headers do not reset the limit", async () => {
    for (let i = 0; i < 10; i++) expect((await post({ token: `guess-${i}` }, { "x-forwarded-for": `10.0.0.${i}` })).status).toBe(403);
    const blocked = await post({ token: SECRET }, { "x-forwarded-for": "10.9.9.9" });
    expect(blocked.status).toBe(429);
    expect(cookieOf(blocked)).toBeNull();
  });

  it("sign-out clears the cookie", async () => {
    const res = await DELETE(new NextRequest(`${ORIGIN}/api/presenter/session`, { method: "DELETE", headers: { origin: ORIGIN, host: "avoiceaway.test" } }), {});
    expect(res.headers.get("set-cookie")).toMatch(/avoiceaway_presenter=;.*Max-Age=0/i);
  });

  it("the proxy check is hidden from everyone but the presenter", async () => {
    expect((await PROXY(new NextRequest(`${ORIGIN}/api/presenter/proxy-check`, { headers: { "x-forwarded-for": "1.2.3.4" } }), {})).status).toBe(404);
    const c = cookieOf(await post({ token: SECRET }))!;
    const body = await (await PROXY(new NextRequest(`${ORIGIN}/api/presenter/proxy-check`, { headers: { cookie: `${PRESENTER_COOKIE}=${c}`, "x-forwarded-for": "1.2.3.4, 5.6.7.8" } }), {})).json();
    expect(body).toMatchObject({ xForwardedFor: ["1.2.3.4", "5.6.7.8"], configuredSource: { kind: "none" }, resolvedClientIp: "unknown" });
  });
});

describe("starting the experience", () => {
  const start = (cookie?: string) => START(new NextRequest(`${ORIGIN}/api/experience/start`, { method: "POST", headers: { origin: ORIGIN, host: "avoiceaway.test", ...(cookie ? { cookie } : {}) } }), {});
  const households = () => getDb().select().from(schema.households);
  const phones = async () => (await getDb().select({ role: schema.users.role, phone: schema.users.phone }).from(schema.users)).filter((u) => u.role === "caregiver").map((u) => u.phone);

  it("a public visitor's household is never marked for calls and never gets the demonstration number", async () => {
    expect((await start()).status).toBe(201);
    expect((await start(`${PRESENTER_COOKIE}=forged`)).status).toBe(201);
    expect((await households()).every((h) => h.presenterAuthorizedAt === null)).toBe(true);
    expect(await phones()).toEqual([null, null]);
  });

  it("the signed-in presenter's household is marked and given the verified number", async () => {
    const c = cookieOf(await post({ token: SECRET }))!;
    expect((await start(`${PRESENTER_COOKIE}=${c}`)).status).toBe(201);
    const [h] = await households();
    expect(h.presenterAuthorizedAt).not.toBeNull();
    expect(await phones()).toEqual(["+919876500001"]);
  });
});
