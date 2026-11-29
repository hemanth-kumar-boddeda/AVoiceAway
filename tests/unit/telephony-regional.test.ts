import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { middleware } from "@/middleware";
import { callTwiml } from "@/server/alerts/telephony";

describe("regional call audio", () => {
  it("plays the clip inside a press-1 Gather and never speaks Telugu through an English voice", () => {
    const xml = callTwiml("ignored", "en-IN", "https://x.test/api/telephony/gather?n=1&t=a", "https://x.test/api/telephony/audio?n=1&t=a");
    expect(xml).toContain('<Gather numDigits="1"');
    expect(xml).toContain("<Play>https://x.test/api/telephony/audio?n=1&amp;t=a</Play>");
    expect(xml).not.toContain("<Say");
  });
  it("keeps the spoken fallback when there is no clip", () => {
    expect(callTwiml("Hello", "hi-IN", "https://x.test/g", null)).toContain('<Say language="hi-IN">Hello</Say>');
  });
});

describe("access gate and Twilio callbacks", () => {
  afterEach(() => { delete process.env.ACCESS_GATE_TOKEN; });
  const call = (path: string) => middleware(new NextRequest(`http://localhost:3000${path}`)).status;
  it("lets only the four self-authenticating telephony routes through without the key", () => {
    process.env.ACCESS_GATE_TOKEN = "gate-test-token";
    for (const p of ["twiml", "gather", "status", "audio"]) expect(call(`/api/telephony/${p}`)).toBe(200);
    expect(call("/")).toBe(401);
    expect(call("/api/telephony/other")).toBe(401);
    expect(call("/api/care/dashboard")).toBe(401);
  });
});
