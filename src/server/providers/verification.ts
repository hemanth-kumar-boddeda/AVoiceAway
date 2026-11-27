import { encodeWav16kMono } from "@/lib/wav";
import { ProviderError, type LlmName, type VerificationResult, type VoiceProviders } from "./types";

type Results = { sarvam: VerificationResult } & Partial<Record<LlmName, VerificationResult>>;

const safeMessage = (err: unknown) => (err instanceof ProviderError ? err.message : "Check failed.");

async function attempt(...calls: (() => Promise<unknown>)[]): Promise<VerificationResult> {
  const at = new Date().toISOString();
  try {
    for (const call of calls) await call();
    return { ok: true, at };
  } catch (err) {
    return { ok: false, at, message: safeMessage(err) };
  }
}

/** Makes one tiny real call per provider. Costs a fraction of a paisa; only runs when a signed-in user asks. */
export async function verifyProviders(p: VoiceProviders, llm: LlmName = "anthropic"): Promise<Results> {
  const silence = encodeWav16kMono(new Float32Array(3200), 16_000);
  const [sarvam, chat] = await Promise.all([
    attempt(() => p.stt.transcribe(silence), () => p.tts.speak("ok", "en-IN")),
    attempt(() => p.chat.reply({ system: "Reply with the single word ok.", messages: [{ role: "user", content: "ping" }] })),
  ]);
  return { sarvam, [llm]: chat };
}

// In-process only: a restart clears it, so "verified" always means "verified since this server started".
// Results merge per provider, so checking Gemini does not erase an earlier Anthropic result.
const cache: { value: Partial<Results> } = ((globalThis as unknown as { saathiVerification?: { value: Partial<Results> } }).saathiVerification ??= { value: {} });

export function recordVerification(results: Results) {
  cache.value = { ...cache.value, ...results };
}

export function getVerificationCache(): Partial<Results> {
  return cache.value;
}
