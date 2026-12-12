/**
 * Spoken-Telugu politeness guard, applied to model replies only (fixed sentences are reviewed text). A human acceptance run
 * heard "... తెలియదు గారూ." (a stuck sentence-final గారూ) and politeness on every sentence. The prompt asks for natural speech;
 * this makes the two worst habits impossible. Attached forms (తెలియదండి, అమ్మగారి) are left alone.
 */
const TELUGU = /[ఀ-౿]/;
const END = "(?=[\\s.!?,।]|$)";
const VOCATIVE_GARU = new RegExp(`\\s+గారూ${END}`, "gu");
const STANDALONE_ANDI = new RegExp(`\\s+అండి${END}`, "gu");

export function naturalTelugu(text: string): string {
  if (!TELUGU.test(text)) return text;
  let seen = 0;
  return text.replace(VOCATIVE_GARU, "").replace(STANDALONE_ANDI, (m) => (seen++ === 0 ? m : ""));
}
