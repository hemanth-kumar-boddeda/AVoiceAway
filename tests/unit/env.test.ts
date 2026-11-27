import { describe, expect, it } from "vitest";
import { providerStatus } from "@/server/env";

describe("providerStatus", () => {
  it("reports both providers as 'key not set' with an empty environment, without throwing", () => {
    const status = providerStatus({});
    expect(status.sarvam).toEqual({ configured: false, verified: false, label: "key not set" });
    expect(status.anthropic).toEqual({ configured: false, verified: false, label: "key not set" });
  });

  it("treats whitespace-only keys as not set", () => {
    expect(providerStatus({ SARVAM_API_KEY: "   " }).sarvam.configured).toBe(false);
  });

  it("distinguishes configured from verified connectivity", () => {
    const status = providerStatus({ ANTHROPIC_API_KEY: "placeholder-value" });
    expect(status.anthropic).toEqual({
      configured: true,
      verified: false,
      label: "configured — connectivity not verified",
    });
  });
});
