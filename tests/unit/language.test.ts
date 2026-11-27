import { describe, expect, it } from "vitest";
import { resolveLanguage } from "@/server/voice/language";

describe("resolveLanguage", () => {
  it("keeps supported detected languages", () => {
    expect(resolveLanguage("te-IN", "en-IN")).toBe("te-IN");
    expect(resolveLanguage("hi-IN", "te-IN")).toBe("hi-IN");
    expect(resolveLanguage("en-IN", "te-IN")).toBe("en-IN");
  });

  it("maps a bare language prefix", () => {
    expect(resolveLanguage("te", "en-IN")).toBe("te-IN");
  });

  it("falls back to the household language when detection is missing, 'unknown', or unsupported", () => {
    expect(resolveLanguage(null, "te-IN")).toBe("te-IN");
    expect(resolveLanguage("unknown", "hi-IN")).toBe("hi-IN");
    expect(resolveLanguage("ta-IN", "te-IN")).toBe("te-IN");
  });

  it("ends at English when even the fallback is unsupported", () => {
    expect(resolveLanguage("ta-IN", "ta-IN")).toBe("en-IN");
  });
});
