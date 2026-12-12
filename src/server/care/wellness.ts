import type { ChatProvider } from "@/server/providers/types";
import { parseCare, type CareIntent } from "./intent";

// Words that suggest the person is telling AVoiceAway about a symptom, a meal, sleep, an activity or a mood. This only
// decides whether to ASK THE MODEL a narrow question; it never writes anything. Missing a rare phrasing means no note,
// never a wrong note. Covers Telugu and Hindi script, romanized Tenglish and Hinglish, and English.
const PARTS = [
    // meals and drinks
    "breakfast|lunch|dinner|tiffin|tiffen|meal|(?<![a-z])(ate|eaten|drank)(?![a-z])|(?<![a-z])had\\s+(my\\s+|some\\s+|two\\s+|three\\s+)?(food|rice|idli|idlis|dosa|chapati|roti|tea|coffee|milk|curd|fruit|snack)|tinnanu|tinnaanu|tinnaa|taagaanu|tagaanu|taagaa|annam|bhojanam|khaana|khana|khaya|khayi|nashta|naashta|chai\\s+pi|తిన్న|టిఫిన్|అన్నం|భోజనం|తాగా|కాఫీ|ఇడ్లీ|దోశ|खाया|खाई|खाना|नाश्ता|चाय|पिया|भोजन",
    // sleep
    "sleep|slept|sleepless|insomnia|(?<![a-z])nap(?![a-z])|nidra|neend|so\\s+nahi|నిద్ర|नींद|सोया|सोई|सो\\s+नहीं",
    // symptoms
    "pain|ache|hurt|sore|headache|dizzy|giddy|nausea|vomit|cough|fever|(?<![a-z])cold(?![a-z])|weak|tired|swelling|itch|breathless|noppi|dard|bukhar|chakkar|kamzori|neeraasam|neerasam|thakaan|thakan|thakawat|alasi|alasata|nirasam|tala\\s*tir|tala\\s*nop|(?<![a-z])thaka|sar\\s*dard|sir\\s*dard|ghabra|jwaram|daggu|vanthi|vaanti|అలసి|थकान|थकावट|నొప్పి|తలనొప్పి|జ్వరం|దగ్గు|నీరసం|అలసట|వాంతి|తల\\s*తిరుగు|दर्द|बुखार|खांसी|खाँसी|चक्कर|कमज़ोर|कमजोर|थकान|उल्टी",
    // activities
    "walk|walked|walking|exercise|garden|temple|prayer|visited|cooked|cooking|watched|neighbou?r|called\\s+me|phoned|gudi|puja|pooja|vanta|నడ|గుడి|పూజ|వంట|ఫోన్\\s*చేశ|टहल|मंदिर|पूजा|खाना\\s+बनाया|फोन\\s+किया|mandir|tahal|wedding|marriage|celebration|pelli|shaadi|పెళ్లి|శుభకార్యం|शादी|granddaughter|grandson|grandchild|manavaralu|మనవరాలు|మనవడు|పోతి|पोती|पोता|(?<![a-z])miss(ing)?(?![a-z])|yaad|gurthu|గుర్తు|याद",
    // mood
    "(?<![a-z])(sad|happy|lonely|worried|anxious|bored|low|upset|angry|scared|alone)(?![a-z])|badha|santosham|ontari|ekela|akela|udaas|khush|బాధ|సంతోషం|ఒంటరి|భయం|బోర్|उदास|खुश|अकेला|अकेली|चिंता|घबराहट",
];
const WELLNESS_HINT = new RegExp(PARTS.join("|"), "iu");
const PART_RES = PARTS.map((x) => new RegExp(x, "iu"));
/** How many different kinds of note the words suggest (meal, sleep, symptom, activity, mood). Two or more means one message may hold several notes. */
export const wellnessKindCount = (transcript: string) => PART_RES.filter((r) => r.test(transcript.normalize("NFC"))).length;
export const looksLikeWellnessNote = (transcript: string) => WELLNESS_HINT.test(transcript.normalize("NFC"));

/** Up to three short notes (symptom, mood, meal, sleep, activity) the person reported about themselves. Proposal only. */
export async function extractWellnessNotes(chat: ChatProvider, transcript: string, signal?: AbortSignal): Promise<CareIntent[]> {
  const raw = await chat.reply({
    system: [
      "You read one thing an older person said (Telugu, Hindi, English or a mix, in any script) and list what they told you about THEMSELVES: how they feel, what they ate or drank, how they slept, what they did, or their mood.",
      'Answer with ONLY a JSON object: {"notes":[{"kind":"symptom"|"mood"|"meal"|"sleep"|"activity","label":"<their own few words, at most 6 words>"}]}',
      "Rules: include only what the person says is happening or happened to them today or last night. A label is a short plain phrase, never a diagnosis, a cause or advice. Medicines taken are not notes. Leave out questions, hypotheticals, other people's news, and complaints about phones or devices. Two kinds of family moment ARE notes: (1) an event the person says they will attend or are looking forward to, as kind activity with their own words including when (\"going to neighbour's daughter's wedding next Sunday\"); (2) missing a family member, as kind mood in their own words (\"missing granddaughter\"). Never add a feeling the person did not say. If there is nothing, answer {\"notes\":[]}.",
      "Examples:",
      '"I had two idlis for breakfast" -> {"notes":[{"kind":"meal","label":"two idlis for breakfast"}]}',
      '"Nenu ee roju tiffin tinnanu, dosa" -> {"notes":[{"kind":"meal","label":"dosa tiffin"}]}',
      '"రాత్రి సరిగ్గా నిద్ర పట్టలేదు, తల కూడా నొప్పిగా ఉంది" -> {"notes":[{"kind":"sleep","label":"సరిగ్గా నిద్ర పట్టలేదు"},{"kind":"symptom","label":"తలనొప్పి"}]}',
      '"Raat ko neend nahi aayi" -> {"notes":[{"kind":"sleep","label":"neend nahi aayi"}]}',
      '"आज मंदिर गई थी, बहुत अच्छा लगा" -> {"notes":[{"kind":"activity","label":"मंदिर गई"},{"kind":"mood","label":"अच्छा लगा"}]}',
      '"Pakkinti ammayi pelli next Sunday, nenu veltunna, chala santosham" -> {"notes":[{"kind":"activity","label":"going to a wedding next Sunday"},{"kind":"mood","label":"happy about the wedding"}]}',
      '"Naa manavaralini chala miss avutunna" -> {"notes":[{"kind":"mood","label":"missing granddaughter"}]}',
      '"my neighbour has a fever" -> {"notes":[]}',
      '"what should I eat for dinner" -> {"notes":[]}',
    ].join("\n"),
    messages: [{ role: "user", content: transcript }],
    signal,
  });
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  try {
    const list = (JSON.parse(raw.slice(start, end + 1)) as { notes?: unknown }).notes;
    if (!Array.isArray(list)) return [];
    return list.slice(0, 3).flatMap((n) => {
      const care = parseCare({ action: "report_wellness", kind: (n as { kind?: unknown })?.kind, label: (n as { label?: unknown })?.label });
      return care?.label?.trim() ? [care] : [];
    });
  } catch {
    return [];
  }
}
