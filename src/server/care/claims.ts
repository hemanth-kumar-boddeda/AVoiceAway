import type { VoiceLanguage } from "@/server/voice/language";

/**
 * Only the system writes records, so AVoiceAway must never SAY something was saved, noted, recorded or passed on unless the
 * system itself said it after the write succeeded (care/phrases.ts). If the conversation model claims it anyway, the
 * sentence is removed before the reply is stored or spoken. Wording-based: a safety net behind the prompt rule.
 */
const CLAIM =
  /(?<![a-z])(i\s*(?:'ve|have|had)?\s*(?:just\s+)?(?:noted|saved|recorded|written\s+(?:it|that)|made\s+a\s+note|told|informed|notified|let\s+\w+\s+know|passed\s+(?:it|that)\s+on)|noted\s+(?:it|that|down)|(?:it|that)\s+(?:is|has\s+been|was)\s+(?:noted|saved|recorded)|(?:will|i'll)\s+(?:tell|inform|let)\s+(?:your|the)\s+(?:family|daughter|son|doctor|caregiver))(?![a-z])|రాసుకున్నా|గుర్తు\s*పెట్టుకున్నా|రాసుకున్నాను|రాశాను|నోట్\s*చేసుకున్నా|సేవ్\s*చేశా|రికార్డ్\s*చేశా|కుటుంబ\s*సభ్యులకు\s*చెప్పా|లిఖించా|(?:కుటుంబ|అమ్మాయి|అబ్బాయి|కూతురి|కొడుకు|వాళ్ళకి|వాళ్లకి|వారికి|డాక్టర్)\S*\s+(?:\S+\s+)?(?:చెప్పే?శా|చెప్పాను|పంపా|పంపించా|పంచుకున్నా)|लिख\s*(?:लिया|लिया\s+है|ली\s+है|लिया\s+मैंने)|नोट\s*कर\s*(?:लिया|लिया\s+है)|सेव\s*कर\s*(?:लिया|दिया)|दर्ज\s*कर\s*(?:लिया|दिया)|(?:परिवार|बेटे|बेटी|डॉक्टर)\s*को\s*बता\s*दि/iu;

// Actions this chat cannot do at all (found by the conversation audit): placing a call or an order, or saying family can already see
// what is said. Family sharing starts only through the consent question, in the system's own fixed words (care/spoken-consent.ts).
const CANNOT_DO =
  /(?<![a-z])(i\s*(?:will|'ll|shall)\s+(?:surely\s+)?remind\s+you|i\s*(?:am|'m)\s+(?:now\s+)?(?:calling|phoning|ordering|booking)|i\s*(?:'ve|have)\s+(?:just\s+)?(?:called|phoned|ordered|booked|placed\s+(?:the|an?)\s+order)|(?:your\s+)?(?:family|son|daughter)\s+can\s+now\s+see)(?![a-z])/iu;

// Telugu, Hindi and romanized (Tenglish, Hinglish) claims of the same unavailable actions, past, present or promised (v6).
// A sentence that asks ("shall I call?"), refuses ("I cannot call") or negates is NOT a claim and is kept.
const CANNOT_DO_LOCAL = new RegExp(
  [
    "(ఫోన్|కాల్)\\s*(చేస్తున్నాను|చేస్తున్నా|చేస్తాను|చేస్తా|చేశాను|చేసాను|చేసేశాను)",
    "(రిమైండర్|అలారం)\\s*(పెట్టాను|పెడతాను|సెట్\\s*చేశాను|సెట్\\s*చేస్తాను|పెట్టేశాను)|గుర్తు\\s*చేస్తాను|గుర్తు\\s*చేస్తా\\b",
    "(ఆర్డర్|బుక్)\\s*(చేశాను|చేసాను|చేస్తాను|చేస్తున్నాను)",
    "(కుటుంబం|కుటుంబానికి|అమ్మాయి|అబ్బాయి|కొడుకు|కూతురు|వాళ్ళ|వాళ్లకి)[^.?!]{0,25}(చెప్పాను|చెప్తాను|చెప్పేశాను|తెలియజేశాను|తెలియజేస్తాను|మెసేజ్\\s*(చేశాను|పంపాను))",
    "(फ़?ोन|कॉल)\\s*(कर\\s*रही\\s*हूँ|कर\\s*रहा\\s*हूँ|कर\\s*रही\\s*हूं|कर\\s*रहा\\s*हूं|कर\\s*दिया|कर\\s*दी\\b|कर\\s*दूँगी|कर\\s*दूँगा|कर\\s*दूंगी|कर\\s*दूंगा|कर\\s*लिया)",
    "याद\\s*दिला\\s*(दूँगी|दूँगा|दूंगी|दूंगा|दिया)|याद\\s*दिलाऊँगी|याद\\s*दिलाऊंगा|रिमाइंडर\\s*(लगा|सेट\\s*कर)\\s*(दिया|दी\\b|दूँगी|दूँगा|दूंगी|दूंगा)",
    "ऑर्डर\\s*(कर\\s*दिया|कर\\s*दी\\b|दे\\s*दिया)",
    "(परिवार|बेटे|बेटी|बच्चों)\\s*को[^।?!]{0,25}(बता\\s*दिया|बता\\s*दूँगी|बता\\s*दूँगा|बता\\s*दूंगी|बता\\s*दूंगा|खबर\\s*कर\\s*दी|संदेश\\s*भेज)",
    "(?<![a-z])(call|phone|fone|reminder|alarm|order)\\s+(chesanu|chesaanu|chesa\\b|chestunnanu|chesthanu|chestanu|kar\\s+diya|kar\\s+di\\b|kar\\s+rah[ai]|kar\\s+dunga|kar\\s+dungi|laga\\s+diya|set\\s+kar\\s+diya)",
    "(?<![a-z])(family|son|daughter|beta|beti|amma)\\b[^.?!]{0,25}(ki|ko)\\s+(chepanu|cheppanu|cheppesanu|bata\\s+diya|bata\\s+dunga|bata\\s+dungi|inform\\s+kar\\s+diya)",
  ].join("|"),
  "iu",
);
const NOT_A_CLAIM = /[?？]|(?<![a-z])(can'?t|cannot|unable|never|no)(?![a-z])|లేను|లేదు|కాదు|చేయలేను|మంటారా|చేయమంటారా|नही|नहीं|क्या|चाहिए|चाहेंगे|सकती\s*नहीं|सकता\s*नहीं|(?<![a-z])(nahi|nahin|ledu|cheyalenu|kya)(?![a-z])/iu;

const NEUTRAL: Record<VoiceLanguage, string> = { "te-IN": "సరే.", "hi-IN": "ठीक है।", "en-IN": "Okay." };

/** Removes sentences that claim a save, note or message, keeping the rest. Returns the text and whether anything was removed. */
export function removeSaveClaims(text: string, language: VoiceLanguage): { text: string; removed: boolean } {
  const sentences = text.match(/[^.!?？।…]*[.!?？।…]+|[^.!?？।…]+$/g) ?? [text];
  const kept = sentences.filter((s) => !CLAIM.test(s.normalize("NFC")) && !CANNOT_DO.test(s) && !(CANNOT_DO_LOCAL.test(s.normalize("NFC")) && !NOT_A_CLAIM.test(s))).map((s) => s.trim()).filter(Boolean);
  if (kept.length === sentences.filter((s) => s.trim()).length) return { text, removed: false };
  return { text: kept.length ? kept.join(" ") : NEUTRAL[language], removed: true };
}
