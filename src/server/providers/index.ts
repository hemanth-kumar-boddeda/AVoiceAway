import { createAnthropicChat } from "./anthropic";
import { log } from "@/server/log";
import { consumeRateLimit } from "@/server/rate-limit";
import { budgetedStt, budgetedTts } from "@/server/voice/budget";
import { createElevenLabsTts } from "./elevenlabs";
import { createGeminiChat } from "./gemini";
import { createSarvamStt, createSarvamTts, parseTtsProfiles } from "./sarvam";
import { ProviderError, type ChatProvider, type LlmName, type SttProvider, type TtsName, type TtsProvider, type VoiceProviders } from "./types";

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

/**
 * Which voice engine speaks. TTS_PROVIDER=elevenlabs|sarvam chooses explicitly; unset: ElevenLabs if its key is set,
 * else Sarvam. There is no automatic switch at run time: one voice is AVoiceAway, so a failing engine means text only
 * (plus stored emergency recordings), never a different-sounding voice.
 */
export function selectTts(env: Env = process.env): { provider: TtsName; problem?: undefined } | { provider: null; problem: string } {
  const explicit = env.TTS_PROVIDER?.trim().toLowerCase();
  const key = { elevenlabs: "ELEVENLABS_API_KEY", sarvam: "SARVAM_API_KEY" } as const;
  if (explicit) {
    if (explicit !== "elevenlabs" && explicit !== "sarvam") return { provider: null, problem: 'TTS_PROVIDER must be "elevenlabs" or "sarvam"' };
    return has(env, key[explicit]) ? { provider: explicit } : { provider: null, problem: `${key[explicit]} not set` };
  }
  if (has(env, key.elevenlabs)) return { provider: "elevenlabs" };
  if (has(env, key.sarvam)) return { provider: "sarvam" };
  return { provider: null, problem: "ELEVENLABS_API_KEY or SARVAM_API_KEY not set" };
}

/** Fails fast, before any rate-limit budget is spent, when a needed key is missing. */
export function requireConfigured(needs: ("sarvam" | "llm")[], env: Env = process.env) {
  if (needs.includes("sarvam") && !has(env, "SARVAM_API_KEY")) throw new ProviderError("sarvam", "not_configured", "SARVAM_API_KEY not set");
  if (needs.includes("llm")) {
    const llm = selectLlm(env);
    if (!llm.provider) throw new ProviderError(env.LLM_PROVIDER?.trim().toLowerCase() === "gemini" ? "gemini" : "anthropic", "not_configured", llm.problem);
  }
}

/**
 * The first engine speaks; if it refuses (its own credit guard), times out or fails, the second engine speaks the same words, so
 * a reply is never silent while a working voice exists. A cancelled request is not retried. If both fail, the real error stands.
 */
export function withTtsFallback(primary: TtsProvider, fallback: TtsProvider): TtsProvider {
  const recoverable = (e: unknown) => e instanceof ProviderError && e.kind !== "aborted";
  const speak: TtsProvider["speak"] = async (text, lang, opts) => {
    try {
      return await primary.speak(text, lang, opts);
    } catch (e) {
      if (!recoverable(e)) throw e;
      log.warn("tts.fallback", { kind: (e as ProviderError).kind });
      return fallback.speak(text, lang, opts);
    }
  };
  const stream: NonNullable<TtsProvider["stream"]> = async (text, lang, opts) => {
    try {
      if (primary.stream) return await primary.stream(text, lang, opts);
    } catch (e) {
      if (!recoverable(e)) throw e;
      log.warn("tts.fallback", { kind: (e as ProviderError).kind });
    }
    if (fallback.stream) return fallback.stream(text, lang, opts);
    const { audio, contentType } = await fallback.speak(text, lang, opts);
    return { body: new Blob([audio as BlobPart]).stream(), contentType };
  };
  return { speak, stream };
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
  const maleSpeakers = Object.fromEntries(
    ([["te-IN", env.SARVAM_TTS_MALE_SPEAKER_TE], ["hi-IN", env.SARVAM_TTS_MALE_SPEAKER_HI], ["en-IN", env.SARVAM_TTS_MALE_SPEAKER_EN]] as const)
      .filter(([, v]) => v?.trim())
      .map(([k, v]) => [k, v!.trim()]),
  );
  const ttsChoice = selectTts(env);
  const dailyCredits = ranged(env.ELEVENLABS_DAILY_CREDITS, 1, 1_000_000) ?? 600;
  const totalCredits = ranged(env.ELEVENLABS_TOTAL_CREDITS, 1, 10_000_000) ?? 2500;
  const sarvamTts = () =>
    createSarvamTts({
      apiKey: sarvamKey!,
      model: env.SARVAM_TTS_MODEL?.trim() || undefined,
      speaker: env.SARVAM_TTS_SPEAKER?.trim() || undefined,
      speakers: perLanguage,
      maleSpeakers,
      profiles: parseTtsProfiles(env.SARVAM_TTS_PROFILES),
      pace: ranged(env.SARVAM_TTS_PACE, 0.5, 2),
      temperature: ranged(env.SARVAM_TTS_TEMPERATURE, 0.01, 1),
    });
  const primaryTts: TtsProvider = ttsChoice.provider === "elevenlabs"
    ? createElevenLabsTts({
        apiKey: env.ELEVENLABS_API_KEY!.trim(),
        voiceId: env.ELEVENLABS_VOICE_ID?.trim() || undefined,
        maleVoiceId: env.ELEVENLABS_VOICE_ID_MALE?.trim() || undefined,
        model: env.ELEVENLABS_MODEL?.trim() || undefined,
        speed: ranged(env.ELEVENLABS_SPEED, 0.7, 1.2) ?? 0.9,
        // Credits are counted in Postgres (daily and 30-day totals) so the free allowance cannot be spent by accident.
        charge: async (credits) => (await consumeRateLimit("tts:eleven:day", dailyCredits, 86_400, credits)).allowed && (await consumeRateLimit("tts:eleven:total", totalCredits, 30 * 86_400, credits)).allowed,
      })
    : ttsChoice.provider === "sarvam" && sarvamKey
    ? sarvamTts()
    : { speak: async () => { throw new ProviderError(env.TTS_PROVIDER?.trim().toLowerCase() === "sarvam" ? "sarvam" : "elevenlabs", "not_configured", ttsChoice.problem ?? "No voice engine is configured"); } };
  // ElevenLabs with a Sarvam key also present: Sarvam speaks whenever ElevenLabs refuses or fails (still charged to the speech budget below).
  const tts = ttsChoice.provider === "elevenlabs" && sarvamKey ? withTtsFallback(primaryTts, sarvamTts()) : primaryTts;

  const llm = selectLlm(env);
  let chat: ChatProvider;
  const level = env.GEMINI_THINKING_LEVEL?.trim().toUpperCase();
  const thinkingLevel = level === "MINIMAL" || level === "LOW" || level === "MEDIUM" || level === "HIGH" ? level : undefined;
  if (llm.provider === "gemini") chat = createGeminiChat({ apiKey: env.GEMINI_API_KEY!.trim(), model: env.GEMINI_MODEL?.trim() || undefined, thinkingLevel, hedgeAfterMs: env.GEMINI_HEDGE_MS === undefined || env.GEMINI_HEDGE_MS.trim() === "" ? 2500 : Number(env.GEMINI_HEDGE_MS), hedgeMaxPerMinute: ranged(env.GEMINI_HEDGE_MAX_PER_MIN, 0, 15) });
  else if (llm.provider === "anthropic") chat = createAnthropicChat({ apiKey: env.ANTHROPIC_API_KEY!.trim(), model: env.CLAUDE_MODEL?.trim() || undefined });
  else {
    const problem = llm.problem ?? "No conversation provider is configured";
    const name: LlmName = env.LLM_PROVIDER?.trim().toLowerCase() === "gemini" ? "gemini" : "anthropic";
    chat = { reply: async () => { throw new ProviderError(name, "not_configured", problem); } };
  }
  // Real providers only: every call is charged to the speech budget (seconds of audio, characters of speech) before it is made.
  const ttsLive = (ttsChoice.provider === "elevenlabs") || (ttsChoice.provider === "sarvam" && Boolean(sarvamKey));
  return { stt: sarvamKey ? budgetedStt(stt) : stt, tts: ttsLive ? budgetedTts(tts) : tts, chat };
}
