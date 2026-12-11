import { describe, expect, it } from "vitest";
import { clientIpFrom, clientIpSource } from "@/server/http";

// Finale hardening: the per-network rate limits must not be bypassable by sending a made-up X-Forwarded-For.
const h = (init: Record<string, string>) => new Headers(init);

describe("client IP source", () => {
  it("defaults to trusting no header at all, and refuses anything it cannot parse", () => {
    expect(clientIpSource({})).toEqual({ kind: "none" });
    for (const v of ["", "first", "xff", "xff:0", "xff:9", "xff:-1", "header:", "header:x-forwarded-for", "header:bad header", "header:a;b"]) expect(clientIpSource({ CLIENT_IP_SOURCE: v })).toEqual({ kind: "none" });
    expect(clientIpSource({ CLIENT_IP_SOURCE: " XFF:2 " })).toEqual({ kind: "xff", hops: 2 });
    expect(clientIpSource({ CLIENT_IP_SOURCE: "header:CF-Connecting-IP" })).toEqual({ kind: "header", name: "cf-connecting-ip" });
  });

  it("with no trusted source, a spoofed X-Forwarded-For or X-Real-IP changes nothing: every request shares one bucket", () => {
    const none = clientIpSource({});
    expect(clientIpFrom(h({ "x-forwarded-for": "1.2.3.4" }), none)).toBe("unknown");
    expect(clientIpFrom(h({ "x-forwarded-for": "5.6.7.8, 10.0.0.1" }), none)).toBe("unknown");
    expect(clientIpFrom(h({ "x-real-ip": "9.9.9.9" }), none)).toBe("unknown");
  });

  it("xff:1 takes the entry the trusted proxy appended, so a client-written leftmost entry is ignored", () => {
    const src = { kind: "xff", hops: 1 } as const;
    // Legitimate: the proxy appended the real address.
    expect(clientIpFrom(h({ "x-forwarded-for": "203.0.113.7" }), src)).toBe("203.0.113.7");
    // Spoofed: the client wrote random addresses first; the proxy still appended the real one last.
    for (const fake of ["1.1.1.1", "2.2.2.2", "3.3.3.3"]) expect(clientIpFrom(h({ "x-forwarded-for": `${fake}, 203.0.113.7` }), src)).toBe("203.0.113.7");
    expect(clientIpFrom(h({ "x-forwarded-for": "1.1.1.1,2.2.2.2 ,  203.0.113.7" }), src)).toBe("203.0.113.7");
  });

  it("xff:2 counts two trusted proxies from the right and refuses a short header", () => {
    const src = { kind: "xff", hops: 2 } as const;
    expect(clientIpFrom(h({ "x-forwarded-for": "6.6.6.6, 198.51.100.4, 10.1.2.3" }), src)).toBe("198.51.100.4");
    expect(clientIpFrom(h({ "x-forwarded-for": "198.51.100.4" }), src)).toBe("unknown");
    expect(clientIpFrom(h({}), src)).toBe("unknown");
  });

  it("only valid addresses count; junk cannot create new buckets", () => {
    const src = { kind: "xff", hops: 1 } as const;
    expect(clientIpFrom(h({ "x-forwarded-for": "1.2.3.4, not-an-ip" }), src)).toBe("unknown");
    expect(clientIpFrom(h({ "x-forwarded-for": `1.2.3.4, ${"a".repeat(500)}` }), src)).toBe("unknown");
    expect(clientIpFrom(h({ "x-forwarded-for": "2001:DB8::1" }), src)).toBe("2001:db8::1");
  });

  it("a configured single header is read only from that header", () => {
    const src = { kind: "header", name: "cf-connecting-ip" } as const;
    expect(clientIpFrom(h({ "cf-connecting-ip": "192.0.2.10", "x-forwarded-for": "1.1.1.1" }), src)).toBe("192.0.2.10");
    expect(clientIpFrom(h({ "x-forwarded-for": "1.1.1.1" }), src)).toBe("unknown");
    expect(clientIpFrom(h({ "cf-connecting-ip": "1.1.1.1, 2.2.2.2" }), src)).toBe("unknown");
  });
});
