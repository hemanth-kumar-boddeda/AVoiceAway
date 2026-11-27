import { describe, expect, it } from "vitest";
import { getProviders, requireConfigured, selectLlm } from "@/server/providers";
import { providerStatus } from "@/server/env";

describe("selectLlm", () => {
  it("has no provider and names both keys when nothing is set", () => {
    expect(selectLlm({})).toEqual({ provider: null, problem: "ANTHROPIC_API_KEY or GEMINI_API_KEY not set" });
  });

  it("picks whichever single key is set", () => {
    expect(selectLlm({ ANTHROPIC_API_KEY: "a" })).toEqual({ provider: "anthropic" });
    expect(selectLlm({ GEMINI_API_KEY: "g" })).toEqual({ provider: "gemini" });
  });

  it("prefers Anthropic when both keys are set and LLM_PROVIDER is not", () => {
    expect(selectLlm({ ANTHROPIC_API_KEY: "a", GEMINI_API_KEY: "g" })).toEqual({ provider: "anthropic" });
  });

  it("honours LLM_PROVIDER, case-insensitively", () => {
    expect(selectLlm({ LLM_PROVIDER: "Gemini", ANTHROPIC_API_KEY: "a", GEMINI_API_KEY: "g" })).toEqual({ provider: "gemini" });
    expect(selectLlm({ LLM_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "a", GEMINI_API_KEY: "g" })).toEqual({ provider: "anthropic" });
  });

  it("does not silently fall back when the chosen provider has no key", () => {
    expect(selectLlm({ LLM_PROVIDER: "gemini", ANTHROPIC_API_KEY: "a" })).toEqual({ provider: null, problem: "GEMINI_API_KEY not set" });
    expect(selectLlm({ LLM_PROVIDER: "anthropic", GEMINI_API_KEY: "g" })).toEqual({ provider: null, problem: "ANTHROPIC_API_KEY not set" });
  });

  it("rejects an unknown LLM_PROVIDER value", () => {
    expect(selectLlm({ LLM_PROVIDER: "gpt", GEMINI_API_KEY: "g" })).toEqual({ provider: null, problem: 'LLM_PROVIDER must be "anthropic" or "gemini"' });
  });

  it("treats blank values as not set", () => {
    expect(selectLlm({ LLM_PROVIDER: "  ", GEMINI_API_KEY: " " }).provider).toBeNull();
  });
});

describe("requireConfigured", () => {
  it("names the speech key", () => {
    expect(() => requireConfigured(["sarvam"], {})).toThrowError(/SARVAM_API_KEY not set/);
  });

  it("names the chat problem for the 'llm' need, and passes when any chat key works", () => {
    expect(() => requireConfigured(["llm"], {})).toThrowError(/ANTHROPIC_API_KEY or GEMINI_API_KEY not set/);
    expect(() => requireConfigured(["llm"], { GEMINI_API_KEY: "g" })).not.toThrow();
    expect(() => requireConfigured(["sarvam", "llm"], { SARVAM_API_KEY: "s", ANTHROPIC_API_KEY: "a" })).not.toThrow();
  });

  it("fails with the configuration problem when LLM_PROVIDER is wrong", () => {
    expect(() => requireConfigured(["llm"], { LLM_PROVIDER: "gemini", ANTHROPIC_API_KEY: "a" })).toThrowError(/GEMINI_API_KEY not set/);
  });
});

describe("getProviders", () => {
  it("never throws without keys, and each call fails with a not_configured error", async () => {
    const p = getProviders({});
    await expect(p.stt.transcribe(new Uint8Array())).rejects.toMatchObject({ kind: "not_configured", message: "SARVAM_API_KEY not set" });
    await expect(p.tts.speak("hi", "en-IN")).rejects.toMatchObject({ kind: "not_configured" });
    await expect(p.chat.reply({ system: "s", messages: [] })).rejects.toMatchObject({ kind: "not_configured", message: "ANTHROPIC_API_KEY or GEMINI_API_KEY not set" });
  });

  it("routes chat to Gemini when only the Gemini key is set", async () => {
    const calls: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL | Request) => {
      calls.push(String(url));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "hi" }] } }] }), { status: 200 });
    }) as typeof fetch;
    try {
      expect(await getProviders({ GEMINI_API_KEY: "g" }).chat.reply({ system: "s", messages: [{ role: "user", content: "x" }] })).toBe("hi");
      expect(calls[0]).toContain("generativelanguage.googleapis.com");
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("providerStatus for Gemini", () => {
  it("reports Gemini like the other providers", () => {
    expect(providerStatus({}).gemini).toEqual({ configured: false, verified: false, label: "key not set" });
    expect(providerStatus({ GEMINI_API_KEY: "g" }).gemini).toMatchObject({ configured: true, verified: false });
    const at = "2026-11-27T10:00:00.000Z";
    expect(providerStatus({ GEMINI_API_KEY: "g" }, { gemini: { ok: true, at } }).gemini).toMatchObject({ verified: true, label: `verified ${at}` });
  });
});
