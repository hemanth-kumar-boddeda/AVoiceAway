import { describe, expect, it, vi } from "vitest";

// These tests check how each provider adapter is configured from the environment. The speech budget needs Postgres and has its own
// integration tests (tests/integration/speech-budget.test.ts), so here it always lets the call through.
vi.mock("@/server/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/server/rate-limit")>()), spendBudgets: async () => ({ allowed: true }) }));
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

describe("getProviders: Gemini model and thinking level from the environment", () => {
  async function geminiBody(env: Record<string, string>) {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }), { status: 200 });
    }) as typeof fetch;
    try {
      await getProviders({ GEMINI_API_KEY: "g", ...env }).chat.reply({ system: "s", messages: [{ role: "user", content: "x" }] });
      return calls[0];
    } finally {
      globalThis.fetch = realFetch;
    }
  }

  it("defaults to gemini-3.5-flash-lite with MINIMAL thinking", async () => {
    const c = await geminiBody({});
    expect(c.url).toContain("/models/gemini-3.5-flash-lite:generateContent");
    expect((c.body.generationConfig as { thinkingConfig: unknown }).thinkingConfig).toEqual({ thinkingLevel: "MINIMAL" });
  });

  it("takes GEMINI_MODEL and GEMINI_THINKING_LEVEL (case-insensitive) and ignores an invalid level", async () => {
    const c = await geminiBody({ GEMINI_MODEL: "gemini-3.8-flash", GEMINI_THINKING_LEVEL: "low" });
    expect(c.url).toContain("/models/gemini-3.8-flash:generateContent");
    expect((c.body.generationConfig as { thinkingConfig: unknown }).thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    const bad = await geminiBody({ GEMINI_THINKING_LEVEL: "extreme" });
    expect((bad.body.generationConfig as { thinkingConfig: unknown }).thinkingConfig).toEqual({ thinkingLevel: "MINIMAL" });
  });
});

describe("getProviders: text-to-speech configuration from the environment", () => {
  async function bodyFor(env: Record<string, string>, lang: string) {
    const bodies: Record<string, unknown>[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ audios: [Buffer.from("x").toString("base64")] }), { status: 200 });
    }) as typeof fetch;
    try {
      await getProviders({ SARVAM_API_KEY: "s", ...env }).tts.speak("hi", lang);
      return bodies[0];
    } finally {
      globalThis.fetch = realFetch;
    }
  }

  it("defaults to bulbul:v3 with Ritu and no pace override", async () => {
    expect(await bodyFor({}, "en-IN")).toMatchObject({ model: "bulbul:v3", speaker: "ritu" });
  });

  it("lets the environment pick an experimental model, speakers (global and per language), pace and temperature", async () => {
    const env = { SARVAM_TTS_MODEL: "bulbul:v4-flash", SARVAM_TTS_SPEAKER: "ritu_hi_conversation", SARVAM_TTS_SPEAKER_TE: "kavitha_te_conversation", SARVAM_TTS_PACE: "0.9", SARVAM_TTS_TEMPERATURE: "0.4" };
    expect(await bodyFor(env, "te-IN")).toMatchObject({ model: "bulbul:v4-flash", speaker: "kavitha_te_conversation", pace: 0.9, temperature: 0.4 });
    expect(await bodyFor(env, "hi-IN")).toMatchObject({ speaker: "ritu_hi_conversation" });
  });

  it("ignores out-of-range or non-numeric pace and temperature instead of failing", async () => {
    const body = await bodyFor({ SARVAM_TTS_PACE: "5", SARVAM_TTS_TEMPERATURE: "hot" }, "en-IN");
    expect(body).not.toHaveProperty("pace");
    expect(body).not.toHaveProperty("temperature");
  });
});
