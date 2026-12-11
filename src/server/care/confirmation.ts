const norm = (s: string) =>
  s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

// A confirmation is a SHORT answer made only of agreement (or refusal) words and polite fillers, in Telugu, Hindi or
// English, in native script or typed in Latin letters. Any other word ("but", "maybe", "also", a medicine name, a time)
// makes it NOT a confirmation: nothing is recorded from an answer that says more than yes or no.
const YES = new Set(
  [
    "yes", "yeah", "yep", "yup", "ok", "okay", "sure", "correct", "right", "exactly", "please", "note", "write", "save", "record",
    "అవును", "ఔను", "అవునండి", "సరే", "సరేనండి", "అలాగే", "రాయండి", "రాసుకోండి", "రాయి", "రాసుకో", "ఊ", "ఊఁ", "ఓకే", "కరెక్ట్", "కరెక్టే", "సరైనది", "అవునవును",
    "avunu", "avunandi", "avnu", "aunu", "sare", "sarenandi", "alage", "alaage", "raayandi", "rayandi", "raasukondi", "rasukondi", "correct", "karekt", "oo",
    "haan", "haa", "haanji", "ji", "bilkul", "theek", "thik", "hai", "sahi", "likh", "lo", "do", "dijiye", "kijiye", "likhiye", "likho",
    "हाँ", "हां", "हाँजी", "हांजी", "जी", "बिल्कुल", "ठीक", "है", "सही", "लिख", "लो", "दो", "दीजिए", "लिखिए", "लिखो", "कीजिए",
    "అవ్ను", "యెస్", "యస్", "ఆ", "హా", "హాఁ", "aa", "ayya", "అయ్యా", "हा", "यस", "ओके", "ओके",
    "andi", "sir", "madam", "amma", "ji", "please",
  ].map(norm),
);
const NO = new Set(
  [
    "no", "nope", "nah", "wrong", "dont", "don", "t", "do", "not", "stop", "cancel", "never", "mind", "incorrect",
    "కాదు", "వద్దు", "లేదు", "వద్దండి", "కాదండి", "లేదండి", "తప్పు", "వద్దులే",
    "kaadu", "kadu", "kaadandi", "vaddu", "vadu", "vaddandi", "ledu", "ledhu", "ledandi", "thappu",
    "nahi", "nahin", "nahi", "naa", "na", "mat", "galat", "rehne", "do", "chhodo", "chodo", "band",
    "नहीं", "नही", "ना", "मत", "गलत", "रहने", "दो", "छोड़ो", "छोड़", "बंद", "नो", "नॉ", "నో", "నోనో", "చాహియే", "chahiye", "चाहिए", "no no", "nahi",
    "andi", "sir", "madam", "amma", "ji", "please",
  ].map(norm),
);
// Words that only appear on one side. A word in both sets (like "do", "ji") is neutral.
const FILLER = new Set(["hai", "है", "lo", "लो", "दो", "dijiye", "दीजिए", "kijiye", "कीजिए", "andi", "sir", "madam", "amma", "ji", "जी", "please", "do", "it", "t", "don", "not", "mind", "go", "ahead", "thanks", "thank", "you", "that", "is", "its", "so", "bhi", "भी", "chahiye", "चाहिए", "చాహియే", "అండి", "గారు", "అమ్మా", "జీ", "garu", "gaaru"].map(norm));
const decisive = (set: Set<string>, other: Set<string>) => (w: string) => set.has(w) && !other.has(w) && !FILLER.has(w);
const yesWord = decisive(YES, NO);
const noWord = decisive(NO, YES);

const NEGATORS = new Set(["not", "don", "dont", "never"]);

/** A plain yes or no to the question just asked. Anything longer, mixed or hedged is NOT a confirmation. */
export function detectConfirmation(text: string): "yes" | "no" | null {
  const t = norm(text);
  const words = t ? t.split(" ") : [];
  if (words.length === 0 || words.length > 5) return null;
  if (!words.every((w) => YES.has(w) || NO.has(w) || FILLER.has(w))) return null; // an unknown word: hedge, detail, or a different subject
  const y = words.some(yesWord);
  const n = words.some(noWord);
  // "not ok", "don't, okay": the negator is a filler on its own, but beside an agreeing word the answer is not a yes.
  const negated = words.some((w) => NEGATORS.has(w));
  return y && !n ? (negated ? null : "yes") : n && !y ? "no" : null;
}
