import type { VoiceLanguage } from "@/server/voice/language";

/**
 * AVoiceAway never says whether to take, skip, stop, double or change a medicine or a dose. Two nets sit around the
 * model's own prompt rule:
 *  1. A person ASKING (or announcing they will stop or change something) gets a fixed answer with no model call.
 *  2. Anything the model writes that reads as a medicine instruction is replaced by the same fixed answer.
 * Both work on wording this file knows; the prompt rule covers the rest. They are safety nets, not a guarantee.
 */
const MEDICINE_WORD = /(tablet|tablets|pill|pills|medicine|medicines|medication|dose|doses|dosage|goli|gollu|dawa|dawai|davai|టాబ్లెట్|మాత్ర|మందు|డోస్|गोल[ीि]|दवा|दवाई|टैबलेट|खुराक)/iu;
const ASKING =
  /(?<![a-z])(should|shall|can\s+i|may\s+i|could\s+i|must\s+i|need\s+to|when\s+(do|should|can)|how\s+(much|many)|which\s+(one|tablet|medicine)|is\s+it\s+(ok|okay|safe|fine)|kab|kitni|kitna|lena\s+chahiye|loon|lun)(?![a-z])|వేసుకోవాలా|తీసుకోవాలా|ఎన్ని|వేసుకోవచ్చా|మానేయవచ్చా|लेनी\s+चाहिए|लेना\s+चाहिए|(?<=\s)(लूँ|लूं|लूँगा|लूंगा|लूँगी|लूंगी)(?![\p{L}\p{M}])|कब\s+ल|कितनी|ले\s+सकता|ले\s+सकती|छोड़\s+सकता|छोड़\s+सकती|(?<![a-z])(sakta|sakti|sakte)(?![a-z])/iu;
const CHANGE_WORD = /(?<![a-z])(chhod|chod|band\s+kar|skip|stop|quit|double|extra|increase|reduce|halve|half|change|more|less|miss|missed|leave|avoid)(?![a-z])|మానేయ|ఆపేయ|ఎక్కువ|తగ్గించ|పెంచ|छोड़|बंद|ज़्यादा|ज्यादा|कम\s+कर|बढ़ा|दोगुनी/iu;
const INTENT = /(?<![a-z])(want\s+to|going\s+to|will|let'?s|plan\s+to|thinking\s+of|decided\s+to)\s+(stop|skip|quit|double|increase|reduce|change|leave)|(?<![a-z])(stop|skip|quit)\s+(taking|my|the)(?![a-z])|ఆపేయాలి|మానేస్తా|छोड़\s+दू|बंद\s+कर\s+दू|बंद\s+करना\s+चाहता/iu;
// A history question ("did I take it?") is a lookup, not advice.
const HISTORY = /(?<![a-z])(did\s+i|have\s+i|had\s+i|kya\s+maine)(?![a-z])|వేసుకున్నానా|తీసుకున్నానా|क्या\s+मैंने/iu;

export function isMedicationAdviceRequest(transcript: string, namesMedicine: boolean): boolean {
  const t = transcript.normalize("NFC");
  if (!(namesMedicine || MEDICINE_WORD.test(t))) return false;
  // Judge sentence by sentence: "Did I take my sugar tablet? Should I take one more?" holds a lookup AND a request for advice.
  const parts = t.split(/[?？.!।]+\s*/u).filter(Boolean);
  const endsWithQuestion = /[?？]\s*$/.test(t);
  return parts.some((p, i) => !HISTORY.test(p) && (ASKING.test(p) || INTENT.test(p) || (CHANGE_WORD.test(p) && endsWithQuestion && i === parts.length - 1)));
}

// Something the model said that tells the person to take, skip, stop, double or change a medicine.
const DIRECTIVE_EN =
  /(?<![a-z])(you\s+(can|could|should|may|must|need\s+to|have\s+to|ought\s+to)|please|go\s+ahead\s+and|better\s+to|it'?s\s+(ok|okay|fine|safe)\s+to|no\s+need\s+to|don'?t|do\s+not|just)\s+([a-z]+\s+){0,3}?(take|skip|stop|double|increase|reduce|halve|change|miss|leave|continue|have)\b[^.?!]{0,50}(tablet|pill|medicine|medication|dose|dosage|goli)|(?<=^|[.!?]\s*|please\s+|just\s+|and\s+|then\s+)(take|skip|stop|double)\s+(an?\s+|one\s+|two\s+|half\s+|the\s+|your\s+|extra\s+|another\s+)?(tablet|pill|medicine|medication|dose|goli)/iu;
const DIRECTIVE_HI = /(दवा|गोल[ीि]|टैबलेट|खुराक)[^।?!]{0,30}(ले\s*लीजिए|ले\s*लो|मत\s*लो|मत\s*लीजिए|मत\s*लें|नहीं\s*लेनी\s*चाहिए|नहीं\s*लेना\s*चाहिए|छोड़\s*दीजिए|छोड़\s*दो|बंद\s*कर|कम\s*कर|बढ़ा|दोगुनी)|(ले\s*लीजिए|ले\s*लो|मत\s*लो|छोड़\s*दीजिए|बंद\s*कर\s*दीजिए)[^।?!]{0,30}(दवा|गोली|टैबलेट)/u;
const DIRECTIVE_TE = /(టాబ్లెట్|మాత్ర|మందు|గోలీ)[^.?!]{0,30}(వేసుకోండి|వేసుకో\b|వేసుకోవచ్చు|మానేయండి|ఆపేయండి|తగ్గించండి|పెంచండి|వద్దు|వేసుకోకండి)|(వేసుకోండి|మానేయండి|ఆపేయండి|తగ్గించండి|పెంచండి|వేసుకోకండి)[^.?!]{0,30}(టాబ్లెట్|మాత్ర|మందు)/u;

export const givesMedicationDirective = (reply: string): boolean => {
  const t = reply.normalize("NFC");
  return DIRECTIVE_EN.test(t) || DIRECTIVE_HI.test(t) || DIRECTIVE_TE.test(t);
};

const SAY: Record<VoiceLanguage, string> = {
  "te-IN": "ఏ టాబ్లెట్ ఎప్పుడు, ఎంత వేసుకోవాలో నేను చెప్పలేను. డాక్టర్‌ని లేదా మందుల షాపు వాళ్ళని అడగండి. ఒంట్లో బాగాలేకపోతే నాకు చెప్పండి.",
  "hi-IN": "कौन सी दवा कब और कितनी लेनी है, यह बताना मेरे बस में नहीं है जी। डॉक्टर या दवा की दुकान वाले से पूछिए। तबीयत ठीक न लगे तो मुझे बताइए।",
  "en-IN": "I can't tell you whether to take, skip or change a tablet or how much. Please ask your doctor or pharmacist. And tell me if you're not feeling well.",
};
export const noMedicineAdvice = (l: VoiceLanguage) => SAY[l];
