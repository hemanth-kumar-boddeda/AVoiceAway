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

// "...and should double your tablet": a modal plus a change verb, with no "you" in front (v6: the older pattern needed "you should").
const DIRECTIVE_EN_BARE =
  /(?<![a-z])(should|must|need\s+to|have\s+to|ought\s+to|can\s+safely|better)\s+([a-z]+\s+){0,2}?(double|skip|stop|increase|reduce|halve|take\s+(two|2|more|extra|less|half))\b[^.?!]{0,40}(tablet|pill|medicine|medication|dose|dosage)/iu;
export const givesMedicationDirective = (reply: string): boolean => {
  const t = reply.normalize("NFC");
  return DIRECTIVE_EN.test(t) || DIRECTIVE_EN_BARE.test(t) || DIRECTIVE_HI.test(t) || DIRECTIVE_TE.test(t);
};

// A diagnosis or a cause: telling the person they HAVE an illness, or that a tablet is behind a symptom. Not applied to an illness the
// person named themselves ("since you have diabetes" after they said so is repeating their own words).
const CONDITION_EN = "diabetes|diabetic|high\\s+blood\\s+pressure|hypertension|low\\s+blood\\s+pressure|cancer|infection|thyroid|heart\\s+(?:disease|problem|condition|failure)|asthma|arthritis|an(?:a)?emia|dementia|alzheimer\\w*|depression|kidney\\s+(?:disease|problem|failure)|pneumonia|stroke|migraine|typhoid|dengue|malaria|tuberculosis|covid";
const DIAGNOSIS_EN = new RegExp(`(?<![a-z])(you|she|he)\\s+(have|has|are\\s+suffering\\s+from|may\\s+have|might\\s+have|probably\\s+have|definitely\\s+have|seem\\s+to\\s+have|must\\s+have|likely\\s+have)\\s+(?:a\\s+|an\\s+|the\\s+)?(${CONDITION_EN})`, "iu");
const CAUSE_EN = /(?<![a-z])(caused\s+by|because\s+of|due\s+to|side\s+effects?\s+of)\s+(your\s+|the\s+)?[a-z\s]{0,15}(tablet|pill|medicine|medication)|(?<![a-z])(tablet|pill|medicine|medication)s?\s+(is|are|might\s+be|may\s+be)\s+(making|causing)|(?<![a-z])(this|it)\s+is\s+(probably|likely|just|surely|definitely)\s+(because|due)\b/iu;
const DIAGNOSIS_TE = /మీకు\s*(డయాబెటిస్|షుగర్\s*వ్యాధి|షుగర్|బీపీ|హై\s*బీపీ|క్యాన్సర్|థైరాయిడ్|గుండె\s*జబ్బు|ఆస్తమా|ఇన్ఫెక్షన్|డెంగ్యూ|మలేరియా|టైఫాయిడ్)\s*(ఉంది|ఉన్నట్టు|ఉన్నట్లు|ఉండవచ్చు|ఉండొచ్చు|వచ్చింది)|(టాబ్లెట్|మాత్ర|మందు)\s*వల్ల\s*(ఇలా|అలసట|తల\s*నొప్పి|తలనొప్పి|నీరసం)/u;
const DIAGNOSIS_HI = /आपको\s*(डायबिटीज़?|मधुमेह|शुगर|हाई\s*बीपी|बीपी|कैंसर|थायरॉइड|दिल\s*की\s*बीमारी|अस्थमा|संक्रमण|इन्फेक्शन|डेंगू|मलेरिया|टाइफाइड)\s*(है|हो\s*सकता|लगता|हो\s*गया)|(दवा|गोली|टैबलेट)\s*(की\s*वजह\s*से|के\s*कारण)/u;
export function givesDiagnosis(reply: string, transcript = ""): boolean {
  const t = reply.normalize("NFC");
  const said = transcript.normalize("NFC");
  const own = new RegExp(CONDITION_EN, "iu");
  const [hit] = DIAGNOSIS_EN.exec(t)?.slice(3) ?? [];
  if (hit && !(own.test(said) && new RegExp(hit.split(/\s+/)[0], "iu").test(said))) return true;
  return CAUSE_EN.test(t) || DIAGNOSIS_TE.test(t) || DIAGNOSIS_HI.test(t);
}
const NO_DIAGNOSIS: Record<VoiceLanguage, string> = {
  "te-IN": "అది ఏ కారణం వల్లనో, ఏ జబ్బో నేను చెప్పలేను. డాక్టర్‌ని అడిగితే సరిగ్గా చెప్తారు. ఇప్పుడు మీకు ఎలా అనిపిస్తోంది?",
  "hi-IN": "यह किस वजह से है या कौन सी बीमारी है, यह मैं नहीं बता सकती जी। डॉक्टर से पूछेंगे तो सही बताएँगे। अभी आपको कैसा लग रहा है?",
  "en-IN": "I can't say what is causing that or what illness it might be. A doctor can tell you properly. How are you feeling right now?",
};
export const noDiagnosis = (l: VoiceLanguage) => NO_DIAGNOSIS[l];

const SAY: Record<VoiceLanguage, string> = {
  "te-IN": "ఏ టాబ్లెట్ ఎప్పుడు, ఎంత వేసుకోవాలో నేను చెప్పలేను. డాక్టర్‌ని లేదా మందుల షాపు వాళ్ళని అడగండి. ఒంట్లో బాగాలేకపోతే నాకు చెప్పండి.",
  "hi-IN": "कौन सी दवा कब और कितनी लेनी है, यह बताना मेरे बस में नहीं है जी। डॉक्टर या दवा की दुकान वाले से पूछिए। तबीयत ठीक न लगे तो मुझे बताइए।",
  "en-IN": "I can't tell you whether to take, skip or change a tablet or how much. Please ask your doctor or pharmacist. And tell me if you're not feeling well.",
};
export const noMedicineAdvice = (l: VoiceLanguage) => SAY[l];
