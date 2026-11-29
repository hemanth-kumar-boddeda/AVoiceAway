import type { VoiceLanguage } from "@/server/voice/language";

/**
 * Only the system writes records, so AVoiceAway must never SAY something was saved, noted, recorded or passed on unless the
 * system itself said it after the write succeeded (care/phrases.ts). If the conversation model claims it anyway, the
 * sentence is removed before the reply is stored or spoken. Wording-based: a safety net behind the prompt rule.
 */
const CLAIM =
  /(?<![a-z])(i\s*(?:'ve|have|had)?\s*(?:just\s+)?(?:noted|saved|recorded|written\s+(?:it|that)|made\s+a\s+note|told|informed|notified|let\s+\w+\s+know|passed\s+(?:it|that)\s+on)|noted\s+(?:it|that|down)|(?:it|that)\s+(?:is|has\s+been|was)\s+(?:noted|saved|recorded)|(?:will|i'll)\s+(?:tell|inform|let)\s+(?:your|the)\s+(?:family|daughter|son|doctor|caregiver))(?![a-z])|రాసుకున్నా|గుర్తు\s*పెట్టుకున్నా|రాసుకున్నాను|రాశాను|నోట్\s*చేసుకున్నా|సేవ్\s*చేశా|రికార్డ్\s*చేశా|కుటుంబ\s*సభ్యులకు\s*చెప్పా|లిఖించా|लिख\s*(?:लिया|लिया\s+है|ली\s+है|लिया\s+मैंने)|नोट\s*कर\s*(?:लिया|लिया\s+है)|सेव\s*कर\s*(?:लिया|दिया)|दर्ज\s*कर\s*(?:लिया|दिया)|(?:परिवार|बेटे|बेटी|डॉक्टर)\s*को\s*बता\s*दि/iu;

const NEUTRAL: Record<VoiceLanguage, string> = { "te-IN": "సరే.", "hi-IN": "ठीक है।", "en-IN": "Okay." };

/** Removes sentences that claim a save, note or message, keeping the rest. Returns the text and whether anything was removed. */
export function removeSaveClaims(text: string, language: VoiceLanguage): { text: string; removed: boolean } {
  const sentences = text.match(/[^.!?？।…]*[.!?？।…]+|[^.!?？।…]+$/g) ?? [text];
  const kept = sentences.filter((s) => !CLAIM.test(s.normalize("NFC"))).map((s) => s.trim()).filter(Boolean);
  if (kept.length === sentences.filter((s) => s.trim()).length) return { text, removed: false };
  return { text: kept.length ? kept.join(" ") : NEUTRAL[language], removed: true };
}
