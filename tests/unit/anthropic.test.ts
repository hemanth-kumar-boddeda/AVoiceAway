import { describe, expect, it } from "vitest";
import { createAnthropicChat } from "@/server/providers/anthropic";
import { ProviderError } from "@/server/providers/types";

type Call = { url: string; init: RequestInit };
function fakeFetch(respond: () => Response) {
  const calls: Call[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return respond();
  }) as typeof fetch;
  return { f, calls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("Anthropic chat adapter", () => {
  it("sends the verified Claude Haiku 5.5 request shape", async () => {
    const { f, calls } = fakeFetch(() => json({ content: [{ type: "text", text: "నమస్తే అమ్మా" }], stop_reason: "end_turn" }));
    const chat = createAnthropicChat({ apiKey: "test-key", fetch: f });
    const text = await chat.reply({ system: "be kind", messages: [{ role: "user", content: "hi" }] });

    expect(text).toBe("నమస్తే అమ్మా");
    expect(calls[0].url).toBe("https://api.anthropic.com/v1/messages");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("test-key");
    expect(headers["anthropic-version"]).toBe("2026-10-21");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).toMatchObject({
      model: "claude-haiku-5-5",
      system: "be kind",
      messages: [{ role: "user", content: "hi" }],
      thinking: { type: "disabled" },
      output_config: { effort: "low" },
    });
    expect(body.max_tokens).toBeGreaterThan(0);
    // Docs: Haiku 5.5 callers should omit sampling parameters.
    for (const banned of ["temperature", "top_p", "top_k"]) expect(body).not.toHaveProperty(banned);
  });

  it("uses CLAUDE_MODEL when provided", async () => {
    const { f, calls } = fakeFetch(() => json({ content: [{ type: "text", text: "ok" }] }));
    await createAnthropicChat({ apiKey: "k", fetch: f, model: "claude-sonnet-5-5" }).reply({ system: "s", messages: [{ role: "user", content: "x" }] });
    expect(JSON.parse(String(calls[0].init.body)).model).toBe("claude-sonnet-5-5");
  });

  it("joins multiple text blocks and ignores non-text blocks", async () => {
    const { f } = fakeFetch(() => json({ content: [{ type: "thinking", thinking: "…" }, { type: "text", text: "a" }, { type: "text", text: "b" }] }));
    expect(await createAnthropicChat({ apiKey: "k", fetch: f }).reply({ system: "s", messages: [{ role: "user", content: "x" }] })).toBe("a b");
  });

  it("treats a reply with no text as unavailable", async () => {
    const { f } = fakeFetch(() => json({ content: [] }));
    await expect(createAnthropicChat({ apiKey: "k", fetch: f }).reply({ system: "s", messages: [{ role: "user", content: "x" }] })).rejects.toMatchObject({ kind: "unavailable" });
  });

  it.each([
    [401, "rejected"],
    [400, "rejected"],
    [429, "unavailable"],
    [529, "unavailable"],
  ])("maps HTTP %i to %s without leaking the key", async (status, kind) => {
    const { f } = fakeFetch(() => json({ error: { message: "x" } }, status));
    const err = await createAnthropicChat({ apiKey: "secret-key-123", fetch: f })
      .reply({ system: "s", messages: [{ role: "user", content: "x" }] })
      .catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ provider: "anthropic", kind });
    expect(String(err.message)).not.toContain("secret-key-123");
  });
});
