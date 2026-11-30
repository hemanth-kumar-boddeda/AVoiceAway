import { encodeWav16kMono } from "@/lib/wav";
import { ProviderError, type LlmName, type TtsName, type VerificationResult, type VoiceProviders } from "./types";

type Results = { sarvam: VerificationResult; elevenlabs?: VerificationResult } & Partial<Record<LlmName, VerificationResult>>;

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
export async function verifyProviders(p: VoiceProviders, llm: LlmName = "anthropic", tts: TtsName = "sarvam"): Promise<Results> {
  const silence = encodeWav16kMono(new Float32Array(3200), 16_000);
  const sarvamCalls = [() => p.stt.transcribe(silence), ...(tts === "sarvam" ? [() => p.tts.speak("ok", "en-IN")] : [])];
  const [sarvam, chat, voice] = await Promise.all([
    attempt(...sarvamCalls),
    attempt(() => p.chat.reply({ system: "Reply with the single word ok.", messages: [{ role: "user", content: "ping" }] })),
    tts === "elevenlabs" ? attempt(() => p.tts.speak("ok", "en-IN")) : Promise.resolve(undefined),
  ]);
  return { sarvam, [llm]: chat, ...(voice ? { elevenlabs: voice } : {}) };
}

// In-process only: a restart clears it, so "verified" always means "verified since this server started".
// Results merge per provider, so checking Gemini does not erase an earlier Anthropic result.
const cache: { value: Partial<Results> } = ((globalThis as unknown as { avoiceawayVerification?: { value: Partial<Results> } }).avoiceawayVerification ??= { value: {} });

export function recordVerification(results: Results) {
  cache.value = { ...cache.value, ...results };
}

export function getVerificationCache(): Partial<Results> {
  return cache.value;
}
