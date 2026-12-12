import { providerFetch } from "./http";
import { ProviderError, type ChatProvider } from "./types";

// Uses generateContent, which Google documents as "legacy but fully supported" (the newer Interactions API
// is the recommended path for new work; see docs/phase-reports/phase-2-live.md for why this adapter uses generateContent).
// The default is a stable Flash-Lite model that has a free tier. Free-tier prompts may be used by Google to
// improve its products, so the free tier must only ever see synthetic data.
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export type ThinkingLevel = "MINIMAL" | "LOW" | "MEDIUM" | "HIGH";
type Options = { apiKey: string; fetch?: typeof fetch; model?: string; timeoutMs?: number; baseUrl?: string; thinkingLevel?: ThinkingLevel; /** A second identical request is sent if the first has not answered by then; the first answer wins. 0 = off. */ hedgeAfterMs?: number; /** Most hedge requests started per minute (the free tier allows about 15 requests a minute in all). Default 5. */ hedgeMaxPerMinute?: number };

type Part = { text?: string; thought?: boolean };
type Candidate = { content?: { parts?: Part[] }; finishReason?: string };

export function createGeminiChat({ apiKey, fetch: rawFetch = fetch, model = DEFAULT_GEMINI_MODEL, timeoutMs = 20_000, baseUrl = "https://generativelanguage.googleapis.com", thinkingLevel = "MINIMAL", hedgeAfterMs = 0, hedgeMaxPerMinute = 5 }: Options): ChatProvider {
  // Optional call log (GEMINI_CALL_LOG=path): one JSON line per request with its status and duration, so a stalled or refused call is visible.
  const logFile = process.env.GEMINI_CALL_LOG;
  const f: typeof fetch = !logFile ? rawFetch : (async (url, init) => {
    const t0 = Date.now();
    const note = (o: object) => void import("node:fs").then((fs) => fs.appendFileSync(logFile, JSON.stringify({ t: t0, ms: Date.now() - t0, ...o }) + "\n")).catch(() => {});
    try {
      const res = await rawFetch(url, init);
      note({ status: res.status, retryAfter: res.headers.get("retry-after") });
      return res;
    } catch (e) {
      note({ error: (e as Error).name });
      throw e;
    }
  }) as typeof fetch;
  const once: ChatProvider["reply"] = async ({ system, messages, signal }) => {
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
  };
  // streamGenerateContent (SSE): same request body, the text arrives in pieces. No hedge and no retry: a failure here is handled by the caller falling back to `reply`.
  const replyStream: NonNullable<ChatProvider["replyStream"]> = async ({ system, messages, signal, onText }) => {
    const res = await providerFetch(
      "gemini",
      f,
      `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
      {
        method: "POST",
        headers: { "x-goog-api-key": apiKey, "content-type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
          generationConfig: { maxOutputTokens: 512, thinkingConfig: { thinkingLevel } },
        }),
      },
      { signal, timeoutMs },
    );
    if (!res.body) throw new ProviderError("gemini", "unavailable", "Gemini returned no stream.");
    let all = "";
    let buffer = "";
    const decoder = new TextDecoder();
    try {
      for (const reader = res.body.getReader(); ; ) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          const body = JSON.parse(line.slice(5)) as { candidates?: Candidate[]; promptFeedback?: { blockReason?: string } };
          if (body.promptFeedback?.blockReason) throw new ProviderError("gemini", "rejected", `Gemini blocked this request (${body.promptFeedback.blockReason}).`);
          const piece = (body.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text!).join("");
          if (piece) { all += piece; onText(all); }
        }
      }
    } catch (e) {
      if (e instanceof ProviderError) throw e;
      if (signal?.aborted) throw new ProviderError("gemini", "aborted", "Request cancelled.");
      throw new ProviderError("gemini", "unavailable", "Gemini stream broke.");
    }
    if (!all.trim()) throw new ProviderError("gemini", "unavailable", "Gemini returned no text.");
    return all.trim();
  };
  if (!(hedgeAfterMs > 0)) return { reply: once, replyStream };
  // Quota protection: one hedge in flight at a time, and a per-minute cap, so a slow spell cannot double the request rate.
  let hedging = false;
  const stamps: number[] = [];
  const mayHedge = () => {
    const now = Date.now();
    while (stamps.length && now - stamps[0] > 60_000) stamps.shift();
    if (hedging || stamps.length >= hedgeMaxPerMinute) return false;
    stamps.push(now);
    return true;
  };
  return {
    replyStream,
    // Tail latency, not the average, is what an older person waits through: in the 2026-12-11 session 1 call in 5 took 5 to 9 s against a 1.5 s median.
    // Calls are independent, so a second request started after hedgeAfterMs usually beats a slow first one. The loser is cancelled.
    async reply(args) {
      const stop = [new AbortController(), new AbortController()];
      const run = (i: number) => once({ ...args, signal: args.signal ? AbortSignal.any([args.signal, stop[i].signal]) : stop[i].signal });
      const first = run(0);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<"late">((r) => (timer = setTimeout(() => r("late"), hedgeAfterMs)));
      const early = await Promise.race([first.then(() => "done" as const, () => "done" as const), late]);
      clearTimeout(timer);
      if (early === "done" || !mayHedge()) return first;
      hedging = true;
      const second = run(1);
      const wins = (p: Promise<string>, other: number) => p.then((v) => (stop[other].abort(), v));
      try {
        return await Promise.any([wins(first, 1), wins(second, 0)]);
      } catch (e) {
        throw (e as AggregateError).errors?.[0] ?? e;
      } finally {
        hedging = false;
      }
    },
  };
}
