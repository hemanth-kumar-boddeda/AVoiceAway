import { describe, expect, it } from "vitest";
import { hashToken, newInviteCode, newSessionToken, normalizeInviteCode } from "@/server/auth/tokens";
import { sessionCookieOptions } from "@/server/auth/cookies";

describe("tokens", () => {
  it("session tokens are long, random and hashed deterministically", () => {
    const a = newSessionToken();
    const b = newSessionToken();
    expect(a).not.toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(hashToken(a)).toEqual(hashToken(a));
    expect(hashToken(a)).not.toContain(a);
  });

  it("invite codes are 8 unambiguous characters shown as XXXX-XXXX", () => {
    for (let i = 0; i < 200; i++) {
      expect(newInviteCode()).toMatch(/^[ABCDEFGHJKMNPQRSTVWXYZ2-9]{4}-[ABCDEFGHJKMNPQRSTVWXYZ2-9]{4}$/);
    }
  });

  it("normalizes user-typed codes", () => {
    expect(normalizeInviteCode(" abcd-efgh ")).toBe("ABCDEFGH");
    expect(normalizeInviteCode("abcd efgh")).toBe("ABCDEFGH");
    expect(normalizeInviteCode("abc")).toBeNull();
    expect(normalizeInviteCode("ABCD-EFGH-1")).toBeNull();
  });
});

describe("sessionCookieOptions", () => {
  it("is httpOnly, SameSite=Lax, and Secure only over HTTPS", () => {
    expect(sessionCookieOptions({ secure: false, maxAgeSeconds: 60 })).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
      maxAge: 60,
    });
    expect(sessionCookieOptions({ secure: true, maxAgeSeconds: 60 }).secure).toBe(true);
  });
});
