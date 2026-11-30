import type { VoiceLanguage } from "./language";

/**
 * A conservative safety net in front of the conversation model. It recognises EXPLICIT, present-tense statements about
 * the person's own urgent symptoms and answers with fixed "press the red Call 112 button" guidance, with no model call
 * (so no model latency and no model outage in the way). It is NOT the Phase 5 emergency system: it creates no alert
 * and says plainly that AVoiceAway cannot call anyone.
 *
 * It deliberately stays quiet for negations ("no chest pain"), hypotheticals ("what if…"), the past ("yesterday…"),
 * other people ("my neighbour…") and media. Those go to the model, whose prompt also tells it to give 112 guidance
 * for anything urgent. Known limit: a real emergency worded with one of those markers ("I can't breathe if I lie
 * down") reaches the model instead of this fixed path, and a wording this list does not know also falls through to the model.
 */
export type UrgentKind = "chest" | "breathing" | "collapse" | "stroke" | "neuro" | "bleeding" | "fall" | "help_request";
export type UrgentResult = { urgent: true; kind: UrgentKind } | { urgent: false };

type Pattern = RegExp | { re: RegExp; also: RegExp };
const RULES: { kind: UrgentKind; patterns: Pattern[] }[] = [
  {
    kind: "chest",
    patterns: [
      /heart\s*(pain|hurts?|aching)|pain\s+in\s+(my\s+|the\s+)?heart|(?<![a-z])dil\s*(lo|me|mein|mai)?\s*(dard|noppi)/iu,
      /chest\s*(pain|tight|tightness|pressure|hurts?|heavy|discomfort|burning)/iu,
      /(pain|pressure|tightness|discomfort)\s*(in|on|around)\s*(my\s*|the\s*)?chest/iu,
      /chest\s*(feels?|is)\s*(very\s*|so\s*|really\s*)?(tight|heavy|painful)/iu,
      /(having|got|think\s+(i'?m|i\s+am)\s+having)\s+(a\s+)?heart\s*attack/iu,
      /(?<![a-z])(chest|chhati|chaati|chati|seene|seena|gunde|gundelo)\s*(lo|me|mein|mai|ke|ka|ki)?\s*(pain|noppi|dard|tight|tightness|heavy|burning)/iu,
      /(ఛాతీ|ఛాతి|చాతీ|చాతి|చాటీ|చాటి|గుండె|చెస్ట్)[^.,!?\n]{0,12}(నొప్పి|పెయిన్|బరువు|ఒత్తిడి|మంట)/u,
      /(నొప్పి|పెయిన్)[^.,!?\n]{0,10}(ఛాతీ|ఛాతి|చాతీ|చాతి|చాటీ|చాటి|గుండె|చెస్ట్)/u,
      /(सीने|सीना|छाती|छाती)[^.,!?।\n]{0,12}(दर्द|जकड़न|भारीपन|दबाव)/u,
      /(दर्द|जकड़न)[^.,!?।\n]{0,10}(सीने|छाती)/u,
    ],
  },
  {
    kind: "breathing",
    patterns: [
      /(can'?t|cannot|can\s+not|unable\s+to|not\s+able\s+to|struggling\s+to|trouble|difficulty|hard\s+to|hardly\s+able\s+to)\s*(breathe|breathing|breath)/iu,
      /short(ness)?\s*of\s*breath|breathless/iu,
      /breath(ing)?\s*(problem|issue|ledu|kastam|kashtam)/iu,
      { re: /ఊపిరి\s*(ఆడ|తీసుకో|పీల్చ)|ఊపిరాడ/u, also: /లేదు|లేద|లేక|కష్ట|ఇబ్బంది|ట్లేదు|ట్లే/u },
      /(सांस|साँस)\s*(नहीं|ना)\s*(आ|ले)/u,
      /(सांस|साँस)\s*लेने\s*में\s*(बहुत\s*)?(तकलीफ|दिक्कत|परेशानी|कठिनाई)/u,
      /दम\s*घुट/u,
      /(सांस|साँस)\s*फूल/u,
      /saans\s*(nahi|nahin|na)\s*(aa|le)/iu,
      /saans\s*lene\s*(me|mein)\s*(bahut\s*)?(takleef|dikkat|pareshani)/iu,
    ],
  },
  {
    kind: "collapse",
    patterns: [
      /(fainted|passed\s+out|blacked\s+out|collapsed|unconscious|about\s+to\s+(faint|pass\s+out)|going\s+to\s+(faint|pass\s+out))/iu,
      /స్పృహ\s*తప్ప|సృహ\s*తప్ప|కళ్ళు\s*తిరిగి\s*పడ|తల\s*తిరిగి\s*పడ|మూర్ఛ/u,
      /बेहोश|चक्कर\s*(आकर|खाकर)\s*गिर/u,
      /behosh|spruha\s*tapp/iu,
    ],
  },
  {
    kind: "stroke",
    patterns: [
      /(face|mouth|smile)\s*(is\s*|feels?\s*|has\s*)?(drooping|drooped|droops|crooked|numb)/iu,
      /slurred\s*(speech|words)|speech\s*(is|has|got)\s*slurred|(can'?t|cannot)\s*(speak|talk)\b/iu,
      /(left|right)\s*(arm|hand|leg|side)\s*(has\s*|is\s*|gone\s*|went\s*|feels?\s*)*(numb|weak|limp|paralys\w*|not\s*moving)/iu,
      /one\s*side\s*(of\s*my\s*(body|face)\s*)?(is\s*|has\s*|gone\s*)*(numb|weak|limp|paralys\w*)/iu,
      /ముఖం\s*(ఒక\s*వైపు\s*)?(వంకర|వాలి)|మాట\s*(రావడం\s*లేదు|తడబడ|ముద్ద)|(ఎడమ|కుడి)\s*(చేయి|కాలు|వైపు)\s*(\S*\s*)?(తిమ్మిర|పని\s*చేయ|స్పర్శ)/u,
      /चेहरा\s*(एक\s*तरफ\s*)?टेढ़ा|बोल\s*नहीं\s*पा|आवाज़?\s*लड़खड़|(बाएं|दाएं|बायां|दायां)\s*(हाथ|पैर|तरफ)\s*(\S*\s*)?(सुन्न|काम\s*नहीं)/u,
    ],
  },
  {
    // Sudden severe headache, sudden loss of sight, sudden confusion, seizure: warning signs that must not wait for a chat.
    kind: "neuro",
    patterns: [
      /worst\s+headache/iu,
      /(terrible|horrible|severe|unbearable|splitting|excruciating)\s+headache[^.,!?\n]{0,30}(sudden|suddenly|all\s+of\s+a\s+sudden|out\s+of\s+nowhere)/iu,
      /(sudden|suddenly|all\s+of\s+a\s+sudden)[^.,!?\n]{0,30}(terrible|horrible|severe|unbearable|splitting|excruciating)\s+headache/iu,
      /(can'?t|cannot|unable\s+to)\s+see\s+anything|lost\s+(my\s+)?(vision|sight)|went\s+blind/iu,
      /(don'?t|do\s+not|can'?t|cannot)\s+(know|remember)\s+where\s+i\s+am/iu,
      /(having|had|got)\s+(a\s+)?seizure/iu,
      { re: /ఎక్కడ\s*ఉన్నానో\s*తెలియ/u, also: /లేదు|లేద|లేక/u },
      /(ఒక్కసారిగా|హఠాత్తుగా)[^.,!?\n]{0,25}(తీవ్రమైన\s*తలనొప్పి|చూపు\s*(పోయింది|కనిపించ))/u,
      /ఫిట్స్\s*వచ్చ/u,
      /अचानक[^.,!?।\n]{0,25}(तेज\S?\s*सिरदर्द|दिखाई\s*नहीं|धुंधला\s*दिख)/u,
      /बहुत\s*तेज\S?\s*सिरदर्द[^.,!?।\n]{0,25}अचानक/u,
      /दौरा\s*पड़/u,
    ],
  },
  {
    kind: "bleeding",
    patterns: [
      /bleeding\s*(heavily|a\s*lot|badly|too\s*much)|(blood|bleeding)\s*(is\s*)?(not|won'?t|isn'?t)\s*(stop|stopping)/iu,
      { re: /రక్తం\s*ఆగ/u, also: /లేదు|ట్లే|లేక/u },
      /రక్తం\s*ఎక్కువగా\s*కారు/u,
      /खून\s*(नहीं\s*रुक|बहुत\s*(बह|निकल)|बंद\s*नहीं)/u,
    ],
  },
  {
    // An explicit request for emergency help, with no symptom named: "call an ambulance", "I need emergency help", "bachao".
    kind: "help_request",
    patterns: [
      /(call|get|bring|need|want|send)\s+(me\s+)?(an?\s+)?ambulance/iu,
      /call\s+(112|108)(?![\d])/iu,
      /(i\s+)?(need|want)\s+(emergency|urgent)\s+help/iu,
      /(?<![a-z])save\s+me(?![a-z])|medical\s+emergency|(?<![a-z])it'?s\s+an?\s+emergency/iu,
      /అంబులెన్స్|ఆంబులెన్స్|కాపాడండి|అత్యవసర\s*సహాయం/u,
      /एम्बुलेंस|एंबुलेंस|बचाओ|बचा\s*लो|इमरजेंसी|आपातकाल/u,
      /(?<![a-z])(ambulance\s*(pilavandi|bulao|chahiye)|bachao|kapadandi)(?![a-z])/iu,
    ],
  },
  {
    kind: "fall",
    patterns: [
      /(fell|fallen)\s*(down)?.{0,25}(can'?t|cannot|unable\s+to)\s*(get\s*up|move|stand)/iu,
      /పడిపోయ.{0,40}లేవ(లేక|లేను|లేకపోతు)/u,
      /गिर\s*(गई|गया|गयी).{0,30}उठ\s*नहीं/u,
      // Romanized: the fall and "cannot get up" often arrive as two clauses, so "cannot get up" counts on its own here.
      /(?<![a-z])uth\s+nahi[n]?\s+pa\s+rah[iae](?![a-z])/iu,
      /(?<![a-z])(levalekapotunna|levalekunna|levalenu|lewalekapotunna|levalekapothunna)(?![a-z])/iu,
    ],
  },
  {
    // Romanized Telugu "I cannot breathe": the Telugu-script forms are matched above.
    kind: "breathing",
    patterns: [/(?<![a-z])(oo?piri|uupiri)\s*(aadatledu|aadatle|aadadam\s+ledu|aadatledhu|aadatlede)(?![a-z])/iu],
  },
];

// Words next to the symptom that cancel it ("no chest pain", "chest pain ledu", "it went away").
export const NEGATION =
  /(?<![a-z])(no|not|never|without|nothing|none|dont|don't|doesnt|doesn't|didnt|didn't|isnt|isn't|wasnt|wasn't|arent|aren't|went\s+away|gone|stopped|subsided)(?![a-z])|లేదు|లేవు|లేదండి|కాదు|లేకుండా|తగ్గింది|తగ్గిపోయింది|नहीं|नही|बिना|कम\s+हो\s+गया|ठीक\s+हो\s+गया|(?<![a-z])(ledu|ledhu|ledandi|kaadu|nahi|nahin|bina)(?![a-z])/iu;

// Anywhere in the clause: hypotheticals, the past, other people, media.
const NOT_NOW_OR_NOT_ME =
  /(?<![a-z])(if|what\s+if|suppose|imagine|in\s+case|yesterday|last\s+(night|week|month|year)|(years?|days?|weeks?|months?)\s+ago|earlier|he|she|they|his|her|their|my\s+(husband|wife|neighbou?r|friend|mother|father|mom|dad|son|daughter|brother|sister|cousin)|someone|somebody|serial|movie|show|news|story|article|reading|watched|heard)(?![a-z])|నిన్న|గత\s|క్రితం|ఒకవేళ|పక్కింటి|మా\s*(ఆయనకు|ఆవిడకు|అమ్మకు|నాన్నకు)|వాళ్ళకి|వాళ్లకి|అతనికి|ఆమెకు|టీవీ|సినిమా|సీరియల్|अगर|मान\s+लो|मानो|(?<![\p{L}\p{M}])कल(?![\p{L}\p{M}])|पिछले|पहले|पड़ोसी|उन्हें|उनको|उसे|उसको|टीवी|फिल्म|सीरियल|खबर/iu;

const CLAUSE_BREAK = /[.,;:!?।\n]+|\s+(?:but|however|though|kaani|కానీ|కాని|కాకపోతే|లేకపోతే|लेकिन|मगर|परंतु)\s+/iu;

// "It is not going away" means the symptom is still there: these phrases carry a negation word but do not cancel the symptom.
const STILL_THERE =
  /(?<![a-z])(not|isn'?t|won'?t|doesn'?t|hasn'?t|haven'?t)\s+(going\s+away|easing|stopping|letting\s+up|getting\s+better|improving|leaving|reducing)(?![a-z])|తగ్గడం\s*లేదు|తగ్గట్లేదు|తగ్గటం\s*లేదు|कम\s+नहीं\s+हो\s+रहा|ठीक\s+नहीं\s+हो\s+रहा|(?<![a-z])(taggatledu|taggadam\s+ledu)(?![a-z])/giu;

// "Since last night" / "कल से" is the past word of a symptom that has lasted until now, not a finished event.
const LASTED_UNTIL_NOW =
  /(?<![a-z])(since|from)\s+(last\s+night|last\s+evening|yesterday|this\s+morning|morning)(?![a-z])|నిన్న\s*(నుండి|నుంచి|నుంచీ)|(?<![\p{L}\p{M}])कल\s+(रात\s+)?से(?![\p{L}\p{M}])/giu;

// A fall in one clause and its injury in the next ("I fell in the bathroom, my hip hurts a lot").
const FELL = /(?<![a-z])(i\s+)?(fell|fallen|slipped\s+and\s+fell|slipped\s+down)(?![a-z])(?!\s+asleep)/iu;
const INJURY = /(?<![a-z])(hurts?|hurting|pain(ful)?|bleeding|broke|broken|swollen|can'?t\s+(move|get\s+up|stand|walk))(?![a-z])/iu;

const words = (s: string, n: number, fromEnd: boolean) => {
  const w = s.trim().split(/\s+/).filter(Boolean);
  return (fromEnd ? w.slice(-n) : w.slice(0, n)).join(" ");
};

function firstUnnegatedMatch(clause: string, pattern: Pattern): boolean {
  const re = "re" in pattern ? pattern.re : pattern;
  const m = re.exec(clause);
  if (!m) return false;
  let end = m.index + m[0].length;
  if ("also" in pattern) {
    // Telugu puts the negation inside the symptom ("ఊపిరి ఆడటం లేదు" = "can't breathe"): the second part is part of the match.
    const rest = pattern.also.exec(clause.slice(end));
    if (!rest) return false;
    end += rest.index + rest[0].length;
  }
  const before = words(clause.slice(0, m.index), 4, true);
  const after = words(clause.slice(end).replace(STILL_THERE, " "), 4, false);
  // The matched words themselves may contain a negation ("can't breathe", "सांस नहीं आ रही"): only the neighbours count.
  return !NEGATION.test(before) && !NEGATION.test(after);
}

// Asking for the family to be told while needing help, with no symptom named. Checked on the whole message because a comma splits the two halves into separate clauses.
const FAMILY_HELP: RegExp[] = [
/(?=.*(family|son|daughter|children))(?=.*(tell|inform|alert|notify|call|contact|batao|bulao|chepandi|teliyajeyandi))(?=.*(help|urgent|emergency|madad))/iu,
/(?=.*కుటుంబ)(?=.*(తెలియజేయ|తెలుపు|చెప్ప|కాల్|ఫోన్))(?=.*(సహాయం|సాయం))/u,
/(?=.*परिवार)(?=.*(बताओ|बताइए|बताएं|बुलाओ|बुलाइए|फोन|कॉल))(?=.*(मदद|सहायता))/u,
];

export function detectUrgent(text: string): UrgentResult {
  const normalised = text.normalize("NFC").toLowerCase().replace(/[’‘`]/g, "'");
  if (!NEGATION.test(normalised) && !NOT_NOW_OR_NOT_ME.test(normalised) && FAMILY_HELP.some((re) => re.test(normalised))) return { urgent: true, kind: "help_request" };
  const clauses = normalised.split(CLAUSE_BREAK).map((c) => c.replace(LASTED_UNTIL_NOW, " "));
  for (const [i, clause] of clauses.entries()) {
    if (!clause || NOT_NOW_OR_NOT_ME.test(clause)) continue;
    for (const rule of RULES) {
      if (rule.patterns.some((p) => firstUnnegatedMatch(clause, p))) return { urgent: true, kind: rule.kind };
    }
    // "I fell in the bathroom, my hip hurts a lot": the fall and the injury arrive in separate clauses.
    const next = clauses[i + 1];
    if (next && FELL.test(clause) && INJURY.test(next) && !NOT_NOW_OR_NOT_ME.test(next) && !NEGATION.test(next)) return { urgent: true, kind: "fall" };
  }
  return { urgent: false };
}

// ── possible emergencies the speech recogniser garbled ────────────────────────────────────────────────────────────
// Sarvam sometimes mishears one letter of a key word ("ఛాతీ" chest as "చాకీ"). A second, narrower net accepts ONE wrong letter in
// the body word, but only next to its pain/difficulty word, only first person and present, and with the same negation,
// hypothetical, past and other-person filters as above. A hit is "suspected": same 112 guidance at once, family told it is unclear.
const lev = (a: string[], b: string[]) => {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
};
const LOCATIVE = /(లోనూ|లో|లొ|కి|ని|में|मे)$/u;
const SUSPECT: { kind: UrgentKind; anchors: string[]; companion: RegExp; negatedCompanion?: boolean }[] = [
  { kind: "chest", anchors: ["ఛాతీ", "చాతీ", "ఛాతి", "చాతి", "छाती"], companion: /నొప్పి|పెయిన్|బరువు|ఒత్తిడి|మంట|दर्द|जकड़न|भारीपन|दबाव/u },
  { kind: "breathing", anchors: ["ఊపిరి"], companion: /ఆడ(ట్లే|ుట్లే|టం\s*లేదు|డం\s*లేదు|లేక)/u, negatedCompanion: true },
];
const nearAnchor = (token: string, anchors: string[]) => {
  const t = [...token.replace(LOCATIVE, "")];
  return t.length >= 3 && anchors.some((a) => lev(t, [...a]) <= 1);
};

export type SuspectedResult = { suspected: true; kind: UrgentKind } | { suspected: false };
/** Only meaningful AFTER detectUrgent said no. Never reads model output: it looks at the person's own transcript only. */
export function detectSuspectedUrgent(text: string): SuspectedResult {
  const normalised = text.normalize("NFC").toLowerCase();
  for (const clause of normalised.split(CLAUSE_BREAK)) {
    if (!clause || NOT_NOW_OR_NOT_ME.test(clause)) continue;
    const tokens = clause.split(/\s+/).filter(Boolean);
    for (const rule of SUSPECT) {
      const i = tokens.findIndex((t) => nearAnchor(t, rule.anchors));
      if (i < 0) continue;
      const near = tokens.slice(Math.max(0, i - 4), i + 6).join(" ");
      if (!rule.companion.test(near)) continue;
      const before = tokens.slice(Math.max(0, i - 4), i).join(" ");
      const after = tokens.slice(i + 1, i + 5).join(" ");
      if (NEGATION.test(before) || (!rule.negatedCompanion && NEGATION.test(after))) continue;
      return { suspected: true, kind: rule.kind };
    }
  }
  return { suspected: false };
}

// A bare call for help with nothing else said ("help me"). It might be an emergency or a request for any help, so AVoiceAway asks;
// it never raises an alert on this alone.
const AMBIGUOUS_HELP = [
  /^(please\s+)?(help|help\s+me|i\s+need\s+help|help\s+me\s+please|please\s+help\s+me)[.!\s]*$/iu,
  /^((దయచేసి|నాకు)\s*)?(సహాయం|సాయం)\s*(కావాలి|చేయండి|చెయ్యండి)[.!\s]*$/u,
  /^(मुझे\s*)?(मदद|सहायता)\s*(चाहिए|करो|कीजिए|करें)[।.!\s]*$/u,
];
export const detectAmbiguousDistress = (text: string): boolean => {
  const t = text.normalize("NFC").trim().toLowerCase();
  return !detectUrgent(t).urgent && AMBIGUOUS_HELP.some((re) => re.test(t));
};

const ASK: Record<VoiceLanguage, string> = {
  "en-IN": "Do you need urgent help right now? Say yes and I'll try to alert your family. If it is urgent, you can also press the red Call 112 button.",
  "te-IN": "మీకు ఇప్పుడు అత్యవసరంగా సహాయం కావాలా అండి? అవును అంటే మీ కుటుంబానికి అలర్ట్ పంపడానికి ప్రయత్నిస్తాను. అత్యవసరమైతే ఎరుపు రంగు కాల్ 112 బటన్ కూడా నొక్కండి.",
  "hi-IN": "क्या आपको अभी तुरंत मदद चाहिए जी? हाँ कहेंगे तो परिवार को अलर्ट भेजने की कोशिश की जाएगी। ज़रूरी हो तो लाल रंग का कॉल 112 बटन भी दबाइए।",
};
const ASK_NO: Record<VoiceLanguage, string> = {
  "en-IN": "Okay, I'm right here. Tell me if anything changes.",
  "te-IN": "సరే అండి, నేను ఇక్కడే ఉన్నాను. ఏమైనా అవసరమైతే చెప్పండి.",
  "hi-IN": "ठीक है जी, मैं यहीं हूँ। कुछ भी ज़रूरत हो तो बताइए।",
};
export const urgentQuestion = (l: VoiceLanguage | null): string => ASK[l ?? "en-IN"];
export const urgentQuestionNo = (l: VoiceLanguage | null): string => ASK_NO[l ?? "en-IN"];

// Fixed, reviewed text: never model output. Each one says plainly that AVoiceAway cannot call anyone.
// The Telugu and Hindi wording still needs review by a native speaker.
const REPLIES: Record<VoiceLanguage, string> = {
  "en-IN": "I'm right here with you. This sounds serious, so please press the red Call 112 button now. If anyone is near you, call out to them to stay with you. I can't call anyone for you, so please press it yourself.",
  "te-IN": "అయ్యో, నేను మీ దగ్గరే ఉన్నాను అండి. ఇది సీరియస్ గా అనిపిస్తోంది, వెంటనే ఎరుపు రంగు కాల్ 112 బటన్ నొక్కండి అండి. దగ్గరలో ఎవరైనా ఉంటే వాళ్ళని పిలవండి. నేను ఎవరికీ కాల్ చేయలేను, మీరే నొక్కాలి అండి.",
  "hi-IN": "मैं आपके साथ हूँ जी। यह गंभीर लग रहा है, अभी लाल रंग का कॉल 112 बटन दबाइए। पास में कोई हो तो उन्हें बुला लीजिए। किसी को फ़ोन लगाना मेरे बस में नहीं है, इसलिए आप खुद दबाइए जी।",
};

export const urgentReply = (language: VoiceLanguage | null): string => REPLIES[language ?? "en-IN"];
export const isUrgentReplyText = (text: string): boolean => Object.values(REPLIES).includes(text);
export const URGENT_REPLIES: Readonly<Record<VoiceLanguage, string>> = REPLIES;
