import type { Emotion } from "@/server/providers/types";
import type { VoiceLanguage } from "./language";

/**
 * Turns a stored reply into what the voice engine is given. The speaker never changes, only the delivery:
 * - Only tags that were listened to are used: [softly] and [laughs]. Any other bracketed or angle-bracketed text,
 *   markdown or stage direction in a reply is removed, so nothing like "(laughs)" or "[sighs]" can be read aloud.
 * - Laughter is allowed only for an "amused" reply and never next to pain, loss or distress words.
 * - "112" is spoken as words, because the digits were mispronounced in a listening test.
 * Stored and displayed text never contains the tags: they exist only in what is sent to the voice engine.
 */

/** Removes anything a listener should never hear read out: tags, stage directions, markdown. */
export function stripDirections(text: string): string {
  return text
    .replace(/\[[^\]]*\]|<[^>]*>|\([^)]*(?:laugh|sigh|pause|smile|giggle|chuckle)[^)]*\)|\*+|_{2,}|`+/giu, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([,.!?।])/g, "$1")
    .replace(/\S+/gu, (w) => (/\p{Script=Telugu}/u.test(w) && /\p{Script=Devanagari}/u.test(w) ? w.replace(/[\u0905-\u094D]/gu, (c) => String.fromCharCode(c.charCodeAt(0) + 0x300)).replace(/\p{Script=Devanagari}/gu, "") : w)) // a model glitch swaps a Telugu letter for its Devanagari twin ("अయ్యో"): one word never mixes the two scripts, so map it back (same offset in Unicode); whole words in either language are untouched
    .trim();
}

const DISTRESS =
  /(pain|hurt|sick|dizzy|bleed|fell|fallen|died|death|passed\s+away|funeral|cry|crying|lonely|alone|noppi|నొప్పి|బాధ|ఏడ్|చనిపో|మరణ|ఒంటరి|दर्द|दुख|रो\s*रह|मृत्यु|चक्कर|बीमार|अकेल)/iu;

/** Delivery for a reply: laughter is downgraded to a soft tone near distress. */
export function effectiveEmotion(text: string, emotion: Emotion | null | undefined): Emotion {
  const e = emotion ?? "neutral";
  return e === "amused" && DISTRESS.test(text) ? "soft" : e;
}

// How "112" is said. Chosen after listening to variants (docs/phase-reports/emergency-pronunciation.md).
export const SPOKEN_112: Record<VoiceLanguage, string> = { "te-IN": "ఒకటి ఒకటి రెండు", "hi-IN": "एक एक दो", "en-IN": "one one two" };

export function spokenNumbers(text: string, language: VoiceLanguage): string {
  return text.replace(/(?<![\d.])112(?![\d])/g, SPOKEN_112[language]);
}

const TAG: Partial<Record<Emotion, string>> = { soft: "[softly] ", amused: "[laughs] " };

/** The exact text sent to ElevenLabs. */
export function renderForSpeech(text: string, emotion: Emotion | null | undefined, language: VoiceLanguage): string {
  const clean = spokenNumbers(stripDirections(text), language);
  return `${TAG[effectiveEmotion(clean, emotion)] ?? ""}${clean}`;
}
