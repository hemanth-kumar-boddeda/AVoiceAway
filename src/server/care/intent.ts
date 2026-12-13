import { z } from "zod";
import { NEGATION } from "@/server/voice/urgent";
import { SLOTS } from "./time";
import { looksLikeWellnessNote } from "./wellness";

/**
 * What the conversation model PROPOSES the person meant. It is never trusted to write anything: every field is
 * validated here, the gates below can cancel or downgrade it, and a medicine report still needs the person's "yes".
 */
export const CareSchema = z.object({
  action: z.enum(["report_medication", "query_medication", "report_wellness", "none"]),
  medication: z.string().max(80).nullish(),
  slot: z.enum(SLOTS).nullish(),
  status: z.enum(["taken", "not_taken"]).nullish(),
  day: z.enum(["today", "yesterday"]).nullish(),
  range: z.enum(["today", "yesterday", "recent"]).nullish(),
  kind: z.enum(["symptom", "mood", "meal", "sleep", "activity"]).nullish(),
  label: z.string().max(80).nullish(),
});
export type CareIntent = z.infer<typeof CareSchema>;

/** Invalid or missing means "no care action": the reply is just conversation. */
export function parseCare(value: unknown): CareIntent | null {
  const r = CareSchema.safeParse(value);
  return r.success && r.data.action !== "none" ? r.data : null;
}

// A negation next to a report ("vesukoledu", "नहीं ली", "didn't take", "haven't"): the model said "taken" but the words say otherwise.
const NOT_TAKEN_WORDS = new RegExp(`${NEGATION.source}|le(?:du|dhu)(?![a-z])|nahi(?:n)?(?![a-z])|(?<![a-z])(?:didn'?t|haven'?t|hadn'?t|never)(?![a-z])`, "iu");
// A plain first-person "took" in the three languages (English, Tenglish vesukunna, Telugu వేసుకున్నా, Hindi ले ली).
const TOOK_WORDS = /(?<![a-z])(?:i\s+)?(?:took|have\s+taken|had\s+taken)(?![a-z])|vesukun(?:na|naanu|nanu)(?![a-z])|వేసుకున్నా|ले\s+ली/iu;
// Not a first-person report of something that happened: a hypothetical, an instruction, or about someone else.
// "no headache", "no pain today", "not having pain", "headache ledu", "తలనొప్పి లేదు", "दर्द नहीं": the symptom is denied, not reported.
const DENIED_SYMPTOM = /(?<![a-z])(no|without|not\s+(?:any|having|feeling))\s+(?:\w+\s+)?(pain|ache|headache|fever|cough|dizz\w*|nausea|vomit\w*|swelling|cold|weakness)|(?:pain|ache|headache|fever|cough|dizziness|noppi|dard|bukhar)\s+(?:is\s+)?(?:not|nahi|nahin|ledu|ledhu)(?![a-z])|(?:నొప్పి|తలనొప్పి|జ్వరం|దగ్గు)\s*(?:అస్సలు\s*)?(?:లేదు|లేవు|లేదండి)|(?:दर्द|सिरदर्द|बुखार|खांसी)\s*(?:बिल्कुल\s*)?(?:नहीं|नही)/iu;
export const NOT_A_REPORT =
  /(?<![a-z])(if|what\s+if|suppose|imagine|should\s+i|shall\s+i|when\s+should|remind|he|she|they|his|her|my\s+(husband|wife|neighbou?r|friend|mother|father|mom|dad|son|daughter|brother|sister)|i'?ll|i\s+will|i\s+am\s+going\s+to|i'?m\s+going\s+to|gonna|plan\s+to|going\s+to\s+take)(?![a-z])|ఒకవేళ|ఆయన|ఆవిడ|అతను|ఆమె|వేసుకుంటా|తీసుకుంటా|వేసుకుందా|वो|उन्होंने|अगर|मान\s+लो|उनकी|लूँगा|लूंगा|लूँगी|लूंगी|लेनी\s+है|लेना\s+है/iu;
export const QUESTION = /[?？]\s*$|(?<![a-z])(did\s+i|have\s+i|do\s+i|was\s+it|kya\s+maine|maine\s+li\s+kya)(?![a-z])|కదా\s*\?|నేనా|వేసుకున్నానా|తీసుకున్నానా|क्या\s+मैंने|मैंने\s+ली\s+क्या/iu;

// Everyday words for a medicine, as older speakers and speech recognition write them: Telugu మాత్ర/బిళ్ళ/మందు and the
// spellings టాబ్లెట్/టేబ్లెట్/ట్యాబ్లెట్, Hindi गोली/दवा/टैबलेट, and the same words typed in Latin letters.
const MEDICINE_WORD =
  /(tablet|tab(?=let)|goli|gollu|golli|medicine|medicin|matra|mathra|maatra|billa|billalu|mandu|mandulu|dawa|dawai|davai|dava|pill|capsule|syrup|టాబ్లె|టేబ్లె|ట్యాబ్లె|టాబ్లేట్|టేబుల్|మాత్ర|బిళ్ళ|బిళ్ల|బిల్ల|మందు|మెడిసిన్|క్యాప్సూల్|గోలీ|గోళీ|గోలి|గోళి|गोली|गोलि|दवा|दवाई|टैबलेट|टेबलेट|कैप्सूल|मेडिसिन)/iu;
const ADVICE =
  /(?<![a-z])(should|shall|can\s+i|may\s+i|must|need\s+to|when\s+(do|should|can)|how\s+(much|many)|which|kab|kitni|kitna)(?![a-z])|వేసుకోవాలా|తీసుకోవాలా|लेनी\s+चाहिए|लेना\s+चाहिए|कब\s+लूँ/iu;
const HISTORY_QUESTION =
  /(?<![a-z])(did\s+i|have\s+i|had\s+i|kya\s+maine|took|taken)(?![a-z])|వేసుకున్నానా|తీసుకున్నానా|क्या\s+मैंने|मैंने[^?]*ली\s*(क्या|थी)|ली\s+थी/iu;
const YESTERDAY = /(?<![a-z])(yesterday|kal|ninna)(?![a-z])|నిన్న|कल/iu;

/**
 * A question about whether or when a medicine was taken is ALWAYS answered from the records, even if the model forgot to
 * say so: otherwise the model answers from the chat history, which may not match what was recorded.
 */
export function inferQuery(transcript: string, mentionsMedicine: boolean): CareIntent | null {
  const t = transcript.normalize("NFC");
  // Only a question about what already happened. "Should I take it now?" is advice, which AVoiceAway does not give from records.
  if (!QUESTION.test(t) || ADVICE.test(t) || !HISTORY_QUESTION.test(t) || !(mentionsMedicine || MEDICINE_WORD.test(t))) return null;
  return { action: "query_medication", range: YESTERDAY.test(t) ? "yesterday" : "today" };
}

/** The words say "tablet", "medicine" and the like, in any of the three scripts: speech recognition often writes a medicine's name in Telugu or Devanagari letters. */
export const mentionsMedicineWord = (transcript: string) => MEDICINE_WORD.test(transcript.normalize("NFC"));

export type Gated = { care: CareIntent | null; clarifyStatus?: boolean };

/** Deterministic checks between the model's proposal and anything the system does with it. */
export function gateCare(transcript: string, care: CareIntent | null): Gated {
  if (!care) return { care: null };
  const text = transcript.normalize("NFC");
  if (care.action === "report_medication" || care.action === "report_wellness") {
    if (NOT_A_REPORT.test(text)) return { care: null };
  }
  if (care.action === "report_medication") {
    if (QUESTION.test(text)) return { care: { ...care, action: "query_medication", range: care.day === "yesterday" ? "yesterday" : "today" } };
    // The model sometimes leaves the status empty on a plain "I took it, but ...". A first-person "took" with no negation, question or
    // hypothetical (those were filtered above) means taken. It is still only a proposal: the person must say yes before anything is written.
    if (!care.status) {
      if (TOOK_WORDS.test(text) && !NOT_TAKEN_WORDS.test(text)) care = { ...care, status: "taken" };
      else return { care: null, clarifyStatus: true };
    }
    if (care.status === "taken" && NOT_TAKEN_WORDS.test(text)) return { care: null, clarifyStatus: true };
  }
  if (care.action === "report_wellness" && (!care.kind || !care.label?.trim())) return { care: null };
  // A note is stored only when the words themselves speak of how they feel, eat, sleep or what they did, and a symptom is not
  // stored when it is denied ("no headache today", "తలనొప్పి లేదు"). Found by the conversation audit: the model's label alone was enough.
  if (care.action === "report_wellness" && (!looksLikeWellnessNote(text) || (care.kind === "symptom" && DENIED_SYMPTOM.test(text)))) return { care: null };
  return { care };
}

export { detectConfirmation } from "./confirmation";
