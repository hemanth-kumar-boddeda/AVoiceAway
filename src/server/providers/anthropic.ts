import { providerFetch } from "./http";
import { ProviderError, type ChatProvider } from "./types";

// Verified against platform.claude.com docs on 2026-11-27: model id, thinking and output_config.effort shapes,
// anthropic-version header. Real connectivity is only proven by POST /api/providers/verify with a key.
export const DEFAULT_MODEL = "claude-haiku-5-5";
const API_VERSION = "2026-10-21";

type Options = { apiKey: string; fetch?: typeof fetch; model?: string; timeoutMs?: number; baseUrl?: string };

export function createAnthropicChat({ apiKey, fetch: f = fetch, model = DEFAULT_MODEL, timeoutMs = 20_000, baseUrl = "https://api.anthropic.com" }: Options): ChatProvider {
  return {
    async reply({ system, messages, signal }) {
      const res = await providerFetch(
        "anthropic",
        f,
        `${baseUrl}/v1/messages`,
        {
          method: "POST",
          headers: { "x-api-key": apiKey, "anthropic-version": API_VERSION, "content-type": "application/json" },
          // Spoken replies are two short sentences, so thinking is off and effort is low for latency.
          // Haiku 5.5 accepts thinking:disabled only at "high" effort or below. Sampling parameters
          // (temperature, top_p, top_k) are intentionally omitted: the docs say Haiku 5.5 callers should omit them.
          body: JSON.stringify({ model, max_tokens: 300, system, messages, thinking: { type: "disabled" }, output_config: { effort: "low" } }),
        },
        { signal, timeoutMs },
      );
      const body = (await res.json().catch(() => null)) as { content?: { type: string; text?: string }[] } | null;
      const text = (body?.content ?? [])
        .filter((b) => b.type === "text" && typeof b.text === "string")
        .map((b) => b.text!.trim())
        .join(" ")
        .trim();
      if (!text) throw new ProviderError("anthropic", "unavailable", "Claude returned no text.");
      return text;
    },
  };
}
