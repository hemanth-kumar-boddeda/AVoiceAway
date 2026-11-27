import { createAnthropicChat } from "./anthropic";
import { createSarvamStt, createSarvamTts } from "./sarvam";
import { ProviderError, type ChatProvider, type SttProvider, type TtsProvider, type VoiceProviders } from "./types";

type Env = Record<string, string | undefined>;

const missing = (provider: "sarvam" | "anthropic", variable: string) => () => {
  throw new ProviderError(provider, "not_configured", `${variable} not set`);
};

/** Fails fast, before any rate-limit budget is spent, when a needed key is missing. */
export function requireConfigured(needs: ("sarvam" | "anthropic")[], env: Env = process.env) {
  if (needs.includes("sarvam") && !env.SARVAM_API_KEY?.trim()) throw new ProviderError("sarvam", "not_configured", "SARVAM_API_KEY not set");
  if (needs.includes("anthropic") && !env.ANTHROPIC_API_KEY?.trim()) throw new ProviderError("anthropic", "not_configured", "ANTHROPIC_API_KEY not set");
}

/** Never throws: an unset key yields providers whose calls fail with a not_configured ProviderError. */
export function getProviders(env: Env = process.env): VoiceProviders {
  const sarvamKey = env.SARVAM_API_KEY?.trim();
  const claudeKey = env.ANTHROPIC_API_KEY?.trim();
  const sarvamMissing = missing("sarvam", "SARVAM_API_KEY");
  const claudeMissing = missing("anthropic", "ANTHROPIC_API_KEY");
  const stt: SttProvider = sarvamKey ? createSarvamStt({ apiKey: sarvamKey }) : { transcribe: async () => sarvamMissing() };
  const tts: TtsProvider = sarvamKey ? createSarvamTts({ apiKey: sarvamKey, speaker: env.SARVAM_TTS_SPEAKER?.trim() || undefined }) : { speak: async () => sarvamMissing() };
  const chat: ChatProvider = claudeKey ? createAnthropicChat({ apiKey: claudeKey, model: env.CLAUDE_MODEL?.trim() || undefined }) : { reply: async () => claudeMissing() };
  return { stt, tts, chat };
}
