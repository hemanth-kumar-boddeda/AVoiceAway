export type ProviderName = "sarvam" | "anthropic" | "gemini" | "elevenlabs" | "twilio";
export type TtsName = "elevenlabs" | "sarvam";

/** How a reply should sound. The speaker never changes; only the delivery does. */
export type Emotion = "neutral" | "warm" | "joy" | "amused" | "soft" | "calm";
export type LlmName = "anthropic" | "gemini";

/**
 * kind: not_configured (no key), rejected (the provider refused this request — bad key, bad input),
 * unavailable (5xx, 429, network), timeout, aborted (the caller cancelled).
 * Messages are safe to show to users: they never contain keys or provider response bodies.
 */
export class ProviderError extends Error {
  constructor(
    readonly provider: ProviderName,
    readonly kind: "not_configured" | "rejected" | "unavailable" | "timeout" | "aborted",
    message: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export type CallOptions = { signal?: AbortSignal; /** Speech-to-text only: the language the person chose. */ language?: string; emotion?: Emotion; /** Which of the two voices the elder chose. Providers without a second voice ignore it. */ voice?: "female" | "male"; /** Multiplier on the engine's configured speaking pace (the elder asked for slower or faster). */ pace?: number };

export interface SttProvider {
  transcribe(wav: Uint8Array, opts?: CallOptions): Promise<{ text: string; languageCode: string | null; languageProbability: number | null }>;
}

export interface TtsProvider {
  speak(text: string, languageCode: string, opts?: CallOptions): Promise<{ audio: Uint8Array; contentType: string }>;
  /**
   * Optional: audio that starts arriving while the rest is still being synthesised, so playback can begin after
   * roughly a quarter of a second instead of after the whole clip. Fails BEFORE returning (with a ProviderError)
   * if the provider rejects the request, so callers can still send a clean error.
   */
  stream?(text: string, languageCode: string, opts?: CallOptions): Promise<{ body: ReadableStream<Uint8Array>; contentType: string }>;
}

export type ChatMessage = { role: "user" | "assistant"; content: string };

export interface ChatProvider {
  reply(input: { system: string; messages: ChatMessage[]; signal?: AbortSignal }): Promise<string>;
  /** Optional (VOICE_STREAMING): the same request, but `onText` receives everything written so far as it arrives; resolves to the whole text. */
  replyStream?(input: { system: string; messages: ChatMessage[]; signal?: AbortSignal; onText: (soFar: string) => void }): Promise<string>;
}

export type VoiceProviders = { stt: SttProvider; tts: TtsProvider; chat: ChatProvider };

export type VerificationResult = { ok: boolean; at: string; message?: string };
