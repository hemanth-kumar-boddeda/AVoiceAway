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
  { signal, timeoutMs }: { signal?: AbortSignal; timeoutMs: number },
): Promise<Response> {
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
  if (res.status === 429) throw new ProviderError(provider, "unavailable", `${name} is busy (rate limit reached). Please wait a minute and try again.`);
  const rejected = [400, 401, 403, 404, 422].includes(res.status);
  throw new ProviderError(provider, rejected ? "rejected" : "unavailable", rejected ? `${name} rejected the request (${res.status}).` : `${name} is unavailable (${res.status}).`);
}
