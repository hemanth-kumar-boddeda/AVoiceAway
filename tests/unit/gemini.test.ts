import { describe, expect, it } from "vitest";
import { createGeminiChat } from "@/server/providers/gemini";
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
const reply = (text: string) => ({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] });
const input = { system: "be kind", messages: [{ role: "user" as const, content: "hi" }] };

describe("rate limiting", () => {
  it("explains a 429 as a rate limit the user can wait out, for any provider", async () => {
    const { f } = fakeFetch(() => json({ error: { message: "quota" } }, 429));
    const err = await createGeminiChat({ apiKey: "k", fetch: f }).reply(input).catch((e) => e);
    expect(err).toMatchObject({ provider: "gemini", kind: "unavailable", message: "Gemini is busy (rate limit reached). Please wait a minute and try again." });
  });
});

describe("Gemini chat adapter", () => {
  it("sends a generateContent request with the key in a header, never in the URL", async () => {
    const { f, calls } = fakeFetch(() => json(reply("నమస్తే అమ్మా")));
    const text = await createGeminiChat({ apiKey: "test-key-123", fetch: f }).reply({
      system: "be kind",
      messages: [
        { role: "user", content: "hi" },
        { role: "assistant", content: "hello" },
        { role: "user", content: "how are you" },
      ],
    });

    expect(text).toBe("నమస్తే అమ్మా");
    expect(calls[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
    expect(calls[0].url).not.toContain("test-key-123");
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("test-key-123");
    expect(headers["content-type"]).toBe("application/json");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.systemInstruction).toEqual({ parts: [{ text: "be kind" }] });
    expect(body.contents).toEqual([
      { role: "user", parts: [{ text: "hi" }] },
      { role: "model", parts: [{ text: "hello" }] },
      { role: "user", parts: [{ text: "how are you" }] },
    ]);
    expect(body.generationConfig.maxOutputTokens).toBeGreaterThan(0);
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "MINIMAL" });
  });

  it("accepts another thinking level, because stronger Gemini models do not allow MINIMAL", async () => {
    const { f, calls } = fakeFetch(() => json(reply("ok")));
    await createGeminiChat({ apiKey: "k", fetch: f, model: "gemini-3.8-flash", thinkingLevel: "LOW" }).reply(input);
    expect(JSON.parse(String(calls[0].init.body)).generationConfig.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
  });

  it("uses GEMINI_MODEL when provided", async () => {
    const { f, calls } = fakeFetch(() => json(reply("ok")));
    await createGeminiChat({ apiKey: "k", fetch: f, model: "gemini-3.8-flash" }).reply(input);
    expect(calls[0].url).toContain("/models/gemini-3.8-flash:generateContent");
  });

  it("joins text parts and drops thought parts", async () => {
    const { f } = fakeFetch(() => json({ candidates: [{ content: { parts: [{ text: "secret reasoning", thought: true }, { text: "a" }, { text: "b" }] } }] }));
    expect(await createGeminiChat({ apiKey: "k", fetch: f }).reply(input)).toBe("a b");
  });

  it("returns text even when the answer was cut off by the token limit", async () => {
    const { f } = fakeFetch(() => json({ candidates: [{ content: { parts: [{ text: "partial" }] }, finishReason: "MAX_TOKENS" }] }));
    expect(await createGeminiChat({ apiKey: "k", fetch: f }).reply(input)).toBe("partial");
  });

  it("treats a blocked prompt as rejected, with the reason", async () => {
    const { f } = fakeFetch(() => json({ promptFeedback: { blockReason: "SAFETY" } }));
    await expect(createGeminiChat({ apiKey: "k", fetch: f }).reply(input)).rejects.toMatchObject({ provider: "gemini", kind: "rejected", message: "Gemini blocked this request (SAFETY)." });
  });

  it("treats a candidate stopped for safety with no text as rejected", async () => {
    const { f } = fakeFetch(() => json({ candidates: [{ finishReason: "SAFETY" }] }));
    await expect(createGeminiChat({ apiKey: "k", fetch: f }).reply(input)).rejects.toMatchObject({ kind: "rejected" });
  });

  it("treats a reply with no text as unavailable", async () => {
    const { f } = fakeFetch(() => json({ candidates: [{ content: { parts: [] }, finishReason: "STOP" }] }));
    await expect(createGeminiChat({ apiKey: "k", fetch: f }).reply(input)).rejects.toMatchObject({ kind: "unavailable" });
  });

  it.each([
    [400, "rejected"],
    [401, "rejected"],
    [403, "rejected"],
    [404, "rejected"],
    [429, "unavailable"],
    [503, "unavailable"],
  ])("maps HTTP %i to %s without leaking the key", async (status, kind) => {
    const { f } = fakeFetch(() => json({ error: { message: "x" } }, status));
    const err = await createGeminiChat({ apiKey: "secret-key-123", fetch: f }).reply(input).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ provider: "gemini", kind });
    expect(String(err.message)).toContain("Gemini");
    expect(String(err.message)).not.toContain("secret-key-123");
  });
});

describe("one bounded retry of a transient 429 / 503", () => {
  const seq = (...rs: (() => Response)[]) => { let i = 0; return fakeFetch(() => rs[Math.min(i++, rs.length - 1)]()); };
  const busy = (status: number, retryAfter = "0") => () => new Response("{}", { status, headers: { "retry-after": retryAfter } });
  const ok = () => json(reply("సరే"));
  it.each([429, 503])("%i then success: one retry, the answer arrives", async (status) => {
    const { f, calls } = seq(busy(status), ok);
    expect(await createGeminiChat({ apiKey: "k", fetch: f }).reply(input)).toBe("సరే");
    expect(calls).toHaveLength(2);
  });
  it("repeated failure: exactly two attempts, then the honest error", async () => {
    const { f, calls } = seq(busy(503));
    await expect(createGeminiChat({ apiKey: "k", fetch: f }).reply(input)).rejects.toMatchObject({ kind: "unavailable" });
    expect(calls).toHaveLength(2);
  });
  it.each([400, 401, 403, 404, 422, 500])("%i is not retried", async (status) => {
    const { f, calls } = seq(busy(status));
    await createGeminiChat({ apiKey: "k", fetch: f }).reply(input).catch(() => {});
    expect(calls).toHaveLength(1);
  });
  it("a Retry-After longer than the patience of a spoken turn is not waited for", async () => {
    const { f, calls } = seq(busy(429, "30"));
    await createGeminiChat({ apiKey: "k", fetch: f }).reply(input).catch(() => {});
    expect(calls).toHaveLength(1);
  });
  it("no retry when too little of the deadline remains", async () => {
    const { f, calls } = seq(busy(429, "1"));
    await createGeminiChat({ apiKey: "k", fetch: f, timeoutMs: 2000 }).reply(input).catch(() => {});
    expect(calls).toHaveLength(1);
  });
  it("cancelling during the wait stops at once with no second request", async () => {
    const { f, calls } = seq(busy(429, "2"), ok);
    const ac = new AbortController();
    const p = createGeminiChat({ apiKey: "k", fetch: f }).reply({ ...input, signal: ac.signal }).catch((e) => e);
    setTimeout(() => ac.abort(), 100);
    expect(await p).toMatchObject({ kind: "aborted" });
    expect(calls).toHaveLength(1);
  });
});

describe("hedged request (tail latency)", () => {
  const slowThenFast = () => {
    let n = 0;
    const f = ((_u: unknown, init?: RequestInit) => {
      const me = ++n;
      return new Promise<Response>((resolve, reject) => {
        const t = setTimeout(() => resolve(json(reply(me === 1 ? "slow" : "fast"))), me === 1 ? 400 : 20);
        init?.signal?.addEventListener("abort", () => { clearTimeout(t); reject(new DOMException("aborted", "AbortError")); });
      });
    }) as unknown as typeof fetch;
    return { f, count: () => n };
  };
  it("sends a second request when the first is slow, and the faster answer wins", async () => {
    const { f, count } = slowThenFast();
    const t0 = Date.now();
    const text = await createGeminiChat({ apiKey: "k", fetch: f, hedgeAfterMs: 50 }).reply(input);
    expect(text).toBe("fast");
    expect(count()).toBe(2);
    expect(Date.now() - t0).toBeLessThan(300);
  });
  it("sends only one request when the first answers in time", async () => {
    const { f, calls } = fakeFetch(() => json(reply("quick")));
    expect(await createGeminiChat({ apiKey: "k", fetch: f, hedgeAfterMs: 200 }).reply(input)).toBe("quick");
    expect(calls).toHaveLength(1);
  });
  it("hedges at most hedgeMaxPerMinute times per minute, so a slow spell cannot spend the free-tier quota twice over", async () => {
    const { f, count } = slowThenFast();
    const chat = createGeminiChat({ apiKey: "k", fetch: f, hedgeAfterMs: 30, hedgeMaxPerMinute: 1 });
    await chat.reply(input); // first call is slow: hedged (2 requests), the fast second wins
    expect(count()).toBe(2);
    const slowAgain = (() => { let n = 0; return ((_u: unknown, init?: RequestInit) => { n++; return new Promise<Response>((r, no) => { const t = setTimeout(() => r(json(reply("slow"))), 120); init?.signal?.addEventListener("abort", () => { clearTimeout(t); no(new DOMException("aborted", "AbortError")); }); }); }) as unknown as typeof fetch; })();
    let calls = 0;
    const counting = ((u: unknown, init?: RequestInit) => { calls++; return slowAgain(u as never, init); }) as unknown as typeof fetch;
    const guarded = createGeminiChat({ apiKey: "k", fetch: counting, hedgeAfterMs: 30, hedgeMaxPerMinute: 0 });
    expect(await guarded.reply(input)).toBe("slow");
    expect(calls).toBe(1);
  });
  it("never runs more than one hedge at a time", async () => {
    let calls = 0;
    const f = ((_u: unknown, init?: RequestInit) => { calls++; return new Promise<Response>((r, no) => { const t = setTimeout(() => r(json(reply("ok"))), 150); init?.signal?.addEventListener("abort", () => { clearTimeout(t); no(new DOMException("aborted", "AbortError")); }); }); }) as unknown as typeof fetch;
    const chat = createGeminiChat({ apiKey: "k", fetch: f, hedgeAfterMs: 30, hedgeMaxPerMinute: 100 });
    await Promise.all([chat.reply(input), chat.reply(input), chat.reply(input)]);
    expect(calls).toBe(4); // three first requests, one hedge
  });
  it("is off by default", async () => {
    const { f, count } = slowThenFast();
    expect(await createGeminiChat({ apiKey: "k", fetch: f }).reply(input)).toBe("slow");
    expect(count()).toBe(1);
  });
});
