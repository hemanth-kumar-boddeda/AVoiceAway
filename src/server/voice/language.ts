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

/**
 * Language by writing system. Telugu and Devanagari letters identify Telugu and Hindi; Latin letters cannot
 * (English, romanized Telugu and romanized Hindi look alike), so Latin text returns null: "not detected".
 */
export function languageFromScript(text: string): VoiceLanguage | null {
  let telugu = 0;
  let devanagari = 0;
  let latin = 0;
  for (const ch of text) {
    if (/[ఀ-౿]/.test(ch)) telugu++;
    else if (/[ऀ-ॿ]/.test(ch)) devanagari++;
    else if (/[A-Za-z]/.test(ch)) latin++;
  }
  if (telugu === 0 && devanagari === 0) return null;
  if (telugu >= devanagari && telugu >= latin) return "te-IN";
  if (devanagari > telugu && devanagari >= latin) return "hi-IN";
  return null;
}

const DIRECTIVE_TARGET: Record<VoiceLanguage, string> = { "te-IN": "Telugu, in Telugu script", "hi-IN": "Hindi, in Devanagari script", "en-IN": "English" };

/**
 * Appended to the latest message sent to the model (never stored). Live testing showed a system-prompt rule alone
 * lets earlier turns in another language pull the reply into that language; a reminder next to the message does not.
 */
export function replyDirective(language: VoiceLanguage | null): string {
  return language ? `[Reply in ${DIRECTIVE_TARGET[language]}.]` : "[Reply in the same language as the message above.]";
}
