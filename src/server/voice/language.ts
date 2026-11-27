// Languages we can both hear (Sarvam STT auto-detect) and speak back (Sarvam TTS) in Phase 2.
export const VOICE_LANGUAGES = ["te-IN", "hi-IN", "en-IN"] as const;
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number];

export const LANGUAGE_NAMES: Record<VoiceLanguage, string> = { "te-IN": "Telugu", "hi-IN": "Hindi", "en-IN": "English" };

function match(code: string | null | undefined): VoiceLanguage | null {
  if (!code) return null;
  const exact = VOICE_LANGUAGES.find((l) => l.toLowerCase() === code.toLowerCase());
  if (exact) return exact;
  return VOICE_LANGUAGES.find((l) => l.split("-")[0] === code.toLowerCase().split("-")[0]) ?? null;
}

/** Detected language if supported, else the household's language, else English. */
export function resolveLanguage(detected: string | null | undefined, fallback: string): VoiceLanguage {
  return match(detected) ?? match(fallback) ?? "en-IN";
}
