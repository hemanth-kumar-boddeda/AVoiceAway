import { providerFetch } from "./http";
import { ProviderError, type ChatProvider } from "./types";

// Uses generateContent, which Google documents as "legacy but fully supported" (the newer Interactions API
// is the recommended path for new work; see docs/phase-reports/phase-2-live.md for why this adapter uses generateContent).
// The default is a stable Flash-Lite model that has a free tier. Free-tier prompts may be used by Google to
// improve its products, so the free tier must only ever see synthetic data.
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export type ThinkingLevel = "MINIMAL" | "LOW" | "MEDIUM" | "HIGH";
type Options = { apiKey: string; fetch?: typeof fetch; model?: string; timeoutMs?: number; baseUrl?: string; thinkingLevel?: ThinkingLevel };

type Part = { text?: string; thought?: boolean };
type Candidate = { content?: { parts?: Part[] }; finishReason?: string };

export function createGeminiChat({ apiKey, fetch: f = fetch, model = DEFAULT_GEMINI_MODEL, timeoutMs = 20_000, baseUrl = "https://generativelanguage.googleapis.com", thinkingLevel = "MINIMAL" }: Options): ChatProvider {
  return {
    async reply({ system, messages, signal }) {
      const res = await providerFetch(
        "gemini",
        f,
        // The key goes in a header, never the URL, so it cannot end up in logs or error text.
        `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
            // Spoken replies are two short sentences, so thinking defaults to its lowest level for latency.
            // (gemini-3.8-flash does not accept MINIMAL; its lowest level is LOW.)
            generationConfig: { maxOutputTokens: 512, thinkingConfig: { thinkingLevel } },
          }),
        },
        { signal, timeoutMs, retryTransient: true },
      );
      const body = (await res.json().catch(() => null)) as { candidates?: Candidate[]; promptFeedback?: { blockReason?: string } } | null;
      const blocked = body?.promptFeedback?.blockReason;
      if (blocked) throw new ProviderError("gemini", "rejected", `Gemini blocked this request (${blocked}).`);

      const candidate = body?.candidates?.[0];
      const text = (candidate?.content?.parts ?? [])
        .filter((p) => !p.thought && typeof p.text === "string")
        .map((p) => p.text!.trim())
        .join(" ")
        .trim();
      if (text) return text;
      if (candidate?.finishReason && ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "RECITATION"].includes(candidate.finishReason)) {
        throw new ProviderError("gemini", "rejected", `Gemini declined to answer (${candidate.finishReason}).`);
      }
      throw new ProviderError("gemini", "unavailable", "Gemini returned no text.");
    },
  };
}
