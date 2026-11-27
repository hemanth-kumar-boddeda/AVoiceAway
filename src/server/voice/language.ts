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

const ENGLISH_WORDS = new Set(
  "the a an is are was were am i my me you your we it its this that these those and or but to of in on for with at from by have has had do does did not no can could will would should what when where how why who which please since if so very just also too today yesterday tomorrow tonight morning been be get got feel feeling still again now then there here they he she him her about after before because".split(" "),
);

/**
 * Language of typed text. Telugu and Devanagari are known from their letters. Latin text is English only when it is
 * clearly made of everyday English words; romanized Telugu or Hindi (Tenglish, Hinglish) and short text stay "not
 * detected" rather than being guessed.
 */
export function languageFromText(text: string): VoiceLanguage | null {
  const scripted = languageFromScript(text);
  if (scripted) return scripted;
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  if (words.length < 3) return null;
  const english = words.filter((w) => ENGLISH_WORDS.has(w)).length;
  return english >= 2 && english / words.length >= 0.3 ? "en-IN" : null;
}
