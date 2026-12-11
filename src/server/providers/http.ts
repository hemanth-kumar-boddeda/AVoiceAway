import { ProviderError, type ProviderName } from "./types";

const DISPLAY: Record<ProviderName, string> = { sarvam: "Sarvam", anthropic: "Anthropic", gemini: "Gemini", elevenlabs: "ElevenLabs", twilio: "Twilio" };

/**
 * One place that turns fetch failures into ProviderErrors: caller cancel, timeout, network, HTTP status.
 * Statuses 400/401/403/404/422 mean the request itself was refused; everything else (429, 5xx, 529) is treated as transient.
 */
export async function providerFetch(
  provider: ProviderName,
  f: typeof fetch,
  url: string,
  init: RequestInit,
  { signal, timeoutMs, retryTransient }: { signal?: AbortSignal; timeoutMs: number; retryTransient?: boolean },
): Promise<Response> {
  const started = Date.now();
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const name = DISPLAY[provider];
  let res: Response;
  try {
    res = await f(url, { ...init, signal: combined });
  } catch {
    if (signal?.aborted) throw new ProviderError(provider, "aborted", "Request cancelled.");
    if (timeout.aborted) throw new ProviderError(provider, "timeout", `${name} took too long to answer.`);
    throw new ProviderError(provider, "unavailable", `${name} could not be reached.`);
  }
  if (res.ok) return res;
  if (retryTransient && (res.status === 429 || res.status === 503)) {
    // One bounded retry of a request that changed nothing on their side: wait Retry-After (no retry if it asks for more than 2 s), only if time remains, stop at once if cancelled.
    const ra = res.headers.get("retry-after");
    const hinted = ra === null ? NaN : /^\d+(\.\d+)?$/.test(ra.trim()) ? Number(ra) * 1000 : Date.parse(ra) - Date.now();
    const wait = Number.isFinite(hinted) ? Math.max(0, hinted) : 500;
    if (wait <= 2000 && timeoutMs - (Date.now() - started) > wait + 1500 && !signal?.aborted) {
      await res.body?.cancel().catch(() => {});
      await new Promise<void>((resolve) => { const t = setTimeout(resolve, wait); signal?.addEventListener("abort", () => { clearTimeout(t); resolve(); }, { once: true }); });
      if (signal?.aborted) throw new ProviderError(provider, "aborted", "Request cancelled.");
      return providerFetch(provider, f, url, init, { signal, timeoutMs: timeoutMs - (Date.now() - started) });
    }
  }
  if (res.status === 429) throw new ProviderError(provider, "unavailable", `${name} is busy (rate limit reached). Please wait a minute and try again.`);
  const rejected = [400, 401, 403, 404, 422].includes(res.status);
  throw new ProviderError(provider, rejected ? "rejected" : "unavailable", rejected ? `${name} rejected the request (${res.status}).` : `${name} is unavailable (${res.status}).`);
}
