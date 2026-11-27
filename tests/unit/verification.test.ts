import { describe, expect, it } from "vitest";
import { providerStatus } from "@/server/env";
import { verifyProviders } from "@/server/providers/verification";
import { ProviderError } from "@/server/providers/types";

const ok = {
  stt: { transcribe: async () => ({ text: "", languageCode: null, languageProbability: null }) },
  tts: { speak: async () => ({ audio: new Uint8Array([1]), contentType: "audio/wav" as const }) },
  chat: { reply: async () => "ok" },
};

describe("verifyProviders", () => {
  it("marks each provider verified only when every call it needs succeeds", async () => {
    const result = await verifyProviders(ok);
    expect(result.sarvam).toMatchObject({ ok: true });
    expect(result.anthropic).toMatchObject({ ok: true });
  });

  it("reports the failing provider with a safe message and leaves the other verified", async () => {
    const result = await verifyProviders({ ...ok, chat: { reply: async () => { throw new ProviderError("anthropic", "rejected", "Anthropic rejected the request (401)."); } } });
    expect(result.anthropic).toMatchObject({ ok: false, message: "Anthropic rejected the request (401)." });
    expect(result.sarvam).toMatchObject({ ok: true });
  });

  it("fails Sarvam when either speech call fails", async () => {
    const result = await verifyProviders({ ...ok, tts: { speak: async () => { throw new ProviderError("sarvam", "unavailable", "down"); } } });
    expect(result.sarvam.ok).toBe(false);
  });
});

describe("verifyProviders with Gemini as the chat provider", () => {
  it("reports the chat result under the chosen provider name", async () => {
    const result = await verifyProviders(ok, "gemini");
    expect(result.gemini).toMatchObject({ ok: true });
    expect(result).not.toHaveProperty("anthropic");
    expect(result.sarvam).toMatchObject({ ok: true });
  });
});

describe("providerStatus with verification results", () => {
  const keys = { SARVAM_API_KEY: "x", ANTHROPIC_API_KEY: "y" };

  it("stays 'not verified' without a result", () => {
    expect(providerStatus(keys).sarvam).toMatchObject({ configured: true, verified: false });
  });

  it("reports verified only after a successful check on a configured provider", () => {
    const at = "2026-11-27T10:00:00.000Z";
    const status = providerStatus(keys, { sarvam: { ok: true, at }, anthropic: { ok: false, at, message: "bad key" } });
    expect(status.sarvam).toMatchObject({ configured: true, verified: true, label: `verified ${at}` });
    expect(status.anthropic).toMatchObject({ configured: true, verified: false, label: "verification failed: bad key" });
  });

  it("never reports verified when the key is not set, even with a stale result", () => {
    const status = providerStatus({}, { sarvam: { ok: true, at: "2026-11-27T10:00:00.000Z" } });
    expect(status.sarvam).toEqual({ configured: false, verified: false, label: "key not set" });
  });
});
