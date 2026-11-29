import type { VoiceLanguage } from "./language";

/**
 * Hindi (and one Telugu noun) mark the SPEAKER's gender. AVoiceAway's fixed sentences are written in the feminine default; when the
 * elder chose the man's voice, the speaker's own forms are switched to masculine here, so the words match the voice that says them.
 * Only first-person forms about AVoiceAway are listed. Sentences about the elder are written gender-neutral instead, because the
 * elder's own gender is never assumed.
 */
const HINDI_FEMININE_TO_MASCULINE: [RegExp, string][] = [
  [/([ऀ-ॿ]+)ूँगी/gu, "$1ूँगा"],
  [/([ऀ-ॿ]+)ूंगी/gu, "$1ूंगा"],
  [/ऊँगी/gu, "ऊँगा"],
  [/ऊंगी/gu, "ऊंगा"],
  [/पाई(?![\p{L}\p{M}])/gu, "पाया"],
  [/नहीं करती(?![\p{L}\p{M}])/gu, "नहीं करता"],
  [/ती हूँ/gu, "ता हूँ"],
  [/ती हूं/gu, "ता हूं"],
  [/रही हूँ/gu, "रहा हूँ"],
  [/रही हूं/gu, "रहा हूं"],
  [/सकी हूँ/gu, "सका हूँ"],
  [/गई हूँ/gu, "गया हूँ"],
  [/गयी हूँ/gu, "गया हूँ"],
];

/** `voice` is the voice the elder chose. Female is the written default, so only the man's voice changes anything. */
export function inVoice(text: string, language: VoiceLanguage, voice: "female" | "male"): string {
  if (voice !== "male") return text;
  if (language === "hi-IN") return HINDI_FEMININE_TO_MASCULINE.reduce((t, [from, to]) => t.replace(from, to), text);
  if (language === "te-IN") return text.replace(/సహాయకురాలిని/gu, "సహాయకుడిని");
  return text;
}

/** For a reply whose language is not known beforehand: both scripts are handled, English is untouched. */
export function inVoiceByScript(text: string, voice: "female" | "male"): string {
  if (voice !== "male") return text;
  return inVoice(inVoice(text, "hi-IN", "male"), "te-IN", "male");
}
