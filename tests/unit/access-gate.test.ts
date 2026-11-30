import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { middleware } from "@/middleware";

const req = (url: string, cookie?: string) => new NextRequest(url, { headers: cookie ? { cookie } : {} });
afterEach(() => delete process.env.ACCESS_GATE_TOKEN);

describe("temporary tunnel access gate", () => {
  it("does nothing when no token is configured", () => {
    expect(middleware(req("http://x.test/api/health")).status).toBe(200);
  });
  it("blocks every request without the secret, including API routes", () => {
    process.env.ACCESS_GATE_TOKEN = "s3cret";
    expect(middleware(req("http://x.test/")).status).toBe(401);
    expect(middleware(req("http://x.test/api/voice/turn")).status).toBe(401);
    expect(middleware(req("http://x.test/?k=wrong")).status).toBe(401);
  });
  it("accepts the secret link once, sets an httpOnly cookie and redirects to a clean URL", () => {
    process.env.ACCESS_GATE_TOKEN = "s3cret";
    const res = middleware(req("http://x.test/elder?k=s3cret"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://x.test/elder");
    const tunnel = middleware(new NextRequest("http://localhost:3101/elder?k=s3cret", { headers: { "x-forwarded-proto": "https", "x-forwarded-host": "demo.example" } }));
    expect(tunnel.headers.get("location")).toBe("https://demo.example/elder");
    expect(tunnel.headers.get("set-cookie")).toMatch(/Secure/i);
    expect(res.headers.get("set-cookie")).toMatch(/avoiceaway_gate=s3cret.*HttpOnly/i);
  });
  it("public demo mode: opens the stage and care APIs to sessions, but hides operational, provider-check and telephony routes", () => {
    process.env.PUBLIC_DEMO = "1";
    try {
      expect(middleware(req("http://x.test/experience")).status).toBe(200);
      expect(middleware(req("http://x.test/api/voice/turn")).status).toBe(200);
      expect(middleware(req("http://x.test/api/proactive")).status).toBe(200); // medicine reminders
      for (const p of ["/api/internal/tick", "/api/providers/verify", "/api/telephony/other"]) expect(middleware(req(`http://x.test${p}`)).status).toBe(404);
      // Twilio's callbacks pass the middleware; the routes themselves refuse unsigned requests (403).
      for (const p of ["/api/telephony/twiml", "/api/telephony/gather", "/api/telephony/status", "/api/telephony/audio"]) expect(middleware(req(`http://x.test${p}`)).status).toBe(200);
      // A gate token, if set, still wins and still blocks everything.
      process.env.ACCESS_GATE_TOKEN = "s3cret";
      expect(middleware(req("http://x.test/experience")).status).toBe(401);
    } finally {
      delete process.env.PUBLIC_DEMO;
    }
  });
  it("lets a request with the cookie through", () => {
    process.env.ACCESS_GATE_TOKEN = "s3cret";
    expect(middleware(req("http://x.test/api/voice/turn", "avoiceaway_gate=s3cret")).status).toBe(200);
    expect(middleware(req("http://x.test/api/voice/turn", "avoiceaway_gate=nope")).status).toBe(401);
  });
});
