import { createAnthropicChat } from "./anthropic";
import { createGeminiChat } from "./gemini";
import { createSarvamStt, createSarvamTts } from "./sarvam";
import { ProviderError, type ChatProvider, type LlmName, type SttProvider, type TtsProvider, type VoiceProviders } from "./types";

type Env = Record<string, string | undefined>;

const KEY_VARIABLE: Record<LlmName, string> = { anthropic: "ANTHROPIC_API_KEY", gemini: "GEMINI_API_KEY" };
const has = (env: Env, name: string) => Boolean(env[name]?.trim());

/** A number from the environment, or undefined when missing, not numeric, or outside the documented range. */
function ranged(value: string | undefined, min: number, max: number): number | undefined {
  const n = Number(value?.trim());
  return value?.trim() && Number.isFinite(n) && n >= min && n <= max ? n : undefined;
}

/**
 * Which conversation provider is active.
 * LLM_PROVIDER=anthropic|gemini chooses explicitly (no silent fallback if its key is missing).
 * Unset: the first provider with a key, preferring Anthropic.
 */
export function selectLlm(env: Env = process.env): { provider: LlmName; problem?: undefined } | { provider: null; problem: string } {
  const explicit = env.LLM_PROVIDER?.trim().toLowerCase();
  if (explicit) {
    if (explicit !== "anthropic" && explicit !== "gemini") return { provider: null, problem: 'LLM_PROVIDER must be "anthropic" or "gemini"' };
    return has(env, KEY_VARIABLE[explicit]) ? { provider: explicit } : { provider: null, problem: `${KEY_VARIABLE[explicit]} not set` };
  }
  if (has(env, KEY_VARIABLE.anthropic)) return { provider: "anthropic" };
  if (has(env, KEY_VARIABLE.gemini)) return { provider: "gemini" };
  return { provider: null, problem: "ANTHROPIC_API_KEY or GEMINI_API_KEY not set" };
}

/** Fails fast, before any rate-limit budget is spent, when a needed key is missing. */
export function requireConfigured(needs: ("sarvam" | "llm")[], env: Env = process.env) {
  if (needs.includes("sarvam") && !has(env, "SARVAM_API_KEY")) throw new ProviderError("sarvam", "not_configured", "SARVAM_API_KEY not set");
  if (needs.includes("llm")) {
    const llm = selectLlm(env);
    if (!llm.provider) throw new ProviderError(env.LLM_PROVIDER?.trim().toLowerCase() === "gemini" ? "gemini" : "anthropic", "not_configured", llm.problem);
  }
}

/** Never throws: an unset key yields providers whose calls fail with a not_configured ProviderError. */
export function getProviders(env: Env = process.env): VoiceProviders {
  const sarvamKey = env.SARVAM_API_KEY?.trim();
  const sarvamMissing = () => {
    throw new ProviderError("sarvam", "not_configured", "SARVAM_API_KEY not set");
  };
  const stt: SttProvider = sarvamKey ? createSarvamStt({ apiKey: sarvamKey }) : { transcribe: async () => sarvamMissing() };
  const perLanguage = Object.fromEntries(
    ([["te-IN", env.SARVAM_TTS_SPEAKER_TE], ["hi-IN", env.SARVAM_TTS_SPEAKER_HI], ["en-IN", env.SARVAM_TTS_SPEAKER_EN]] as const)
      .filter(([, v]) => v?.trim())
      .map(([k, v]) => [k, v!.trim()]),
  );
  const tts: TtsProvider = sarvamKey
    ? createSarvamTts({
        apiKey: sarvamKey,
        model: env.SARVAM_TTS_MODEL?.trim() || undefined,
        speaker: env.SARVAM_TTS_SPEAKER?.trim() || undefined,
        speakers: perLanguage,
        pace: ranged(env.SARVAM_TTS_PACE, 0.5, 2),
        temperature: ranged(env.SARVAM_TTS_TEMPERATURE, 0.01, 1),
      })
    : { speak: async () => sarvamMissing() };

  const llm = selectLlm(env);
  let chat: ChatProvider;
  const level = env.GEMINI_THINKING_LEVEL?.trim().toUpperCase();
  const thinkingLevel = level === "MINIMAL" || level === "LOW" || level === "MEDIUM" || level === "HIGH" ? level : undefined;
  if (llm.provider === "gemini") chat = createGeminiChat({ apiKey: env.GEMINI_API_KEY!.trim(), model: env.GEMINI_MODEL?.trim() || undefined, thinkingLevel });
  else if (llm.provider === "anthropic") chat = createAnthropicChat({ apiKey: env.ANTHROPIC_API_KEY!.trim(), model: env.CLAUDE_MODEL?.trim() || undefined });
  else {
    const problem = llm.problem ?? "No conversation provider is configured";
    const name: LlmName = env.LLM_PROVIDER?.trim().toLowerCase() === "gemini" ? "gemini" : "anthropic";
    chat = { reply: async () => { throw new ProviderError(name, "not_configured", problem); } };
  }
  return { stt, tts, chat };
}
