import { describe, expect, it } from "vitest";
import { issuePresenterCookie, PRESENTER_SESSION_SECONDS, presenterConfigured, presenterTokenMatches, verifyPresenterCookie } from "@/server/presenter";

const SECRET = "s".repeat(20) + "-presenter-secret-xyz"; // synthetic, 41 characters
const ENV = { PRESENTER_TOKEN: SECRET };
const NOW = Date.UTC(2026, 11, 13, 4, 0, 0);

describe("presenter access", () => {
  it("is off unless a secret of at least 32 characters is configured", () => {
    expect(presenterConfigured({})).toBe(false);
    expect(presenterConfigured({ PRESENTER_TOKEN: "short" })).toBe(false);
    expect(presenterConfigured({ PRESENTER_TOKEN: " ".repeat(40) })).toBe(false);
    expect(presenterConfigured(ENV)).toBe(true);
    expect(issuePresenterCookie(NOW, {})).toBeNull();
    expect(presenterTokenMatches("anything", {})).toBe(false);
  });

  it("accepts only the exact secret", () => {
    expect(presenterTokenMatches(SECRET, ENV)).toBe(true);
    for (const wrong of ["", SECRET.slice(0, -1), SECRET + "x", SECRET.toUpperCase(), null, undefined, 42, "x".repeat(600)]) expect(presenterTokenMatches(wrong, ENV)).toBe(false);
  });

  it("issues a cookie that holds no secret and verifies until it expires", () => {
    const c = issuePresenterCookie(NOW, ENV)!;
    expect(c).not.toContain(SECRET);
    expect(verifyPresenterCookie(c, NOW, ENV)).toBe(true);
    expect(verifyPresenterCookie(c, NOW + (PRESENTER_SESSION_SECONDS - 5) * 1000, ENV)).toBe(true);
    expect(verifyPresenterCookie(c, NOW + (PRESENTER_SESSION_SECONDS + 1) * 1000, ENV)).toBe(false);
  });

  it("refuses forged, altered, extended and foreign cookies", () => {
    const c = issuePresenterCookie(NOW, ENV)!;
    const [exp, mac] = c.split(".");
    expect(verifyPresenterCookie(`${Number(exp) + 3600}.${mac}`, NOW, ENV)).toBe(false); // extended expiry, old signature
    expect(verifyPresenterCookie(`${exp}.${mac.slice(0, -1)}A`, NOW, ENV)).toBe(false);
    expect(verifyPresenterCookie("1", NOW, ENV)).toBe(false);
    expect(verifyPresenterCookie("true", NOW, ENV)).toBe(false);
    expect(verifyPresenterCookie("", NOW, ENV)).toBe(false);
    expect(verifyPresenterCookie(undefined, NOW, ENV)).toBe(false);
    // Signed with a different secret, or after the secret was rotated.
    const other = issuePresenterCookie(NOW, { PRESENTER_TOKEN: "o".repeat(40) })!;
    expect(verifyPresenterCookie(other, NOW, ENV)).toBe(false);
    expect(verifyPresenterCookie(c, NOW, { PRESENTER_TOKEN: "r".repeat(40) })).toBe(false);
    // Presenter access turned off: every existing cookie stops working.
    expect(verifyPresenterCookie(c, NOW, {})).toBe(false);
  });

  it("refuses a validly signed cookie that claims a longer life than the server ever issues", async () => {
    const { createHmac } = await import("node:crypto");
    const exp = Math.floor(NOW / 1000) + PRESENTER_SESSION_SECONDS * 10;
    const mac = createHmac("sha256", SECRET).update(`avoiceaway.presenter.v1.${exp}`).digest("base64url");
    expect(verifyPresenterCookie(`${exp}.${mac}`, NOW, ENV)).toBe(false);
  });
});
