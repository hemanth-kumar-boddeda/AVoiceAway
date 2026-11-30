import { appendCareEvent } from "@/server/events";
import { and, eq } from "drizzle-orm";
import type { SessionUser, Tx } from "@/server/auth/sessions";
import { detectConfirmation } from "@/server/care/confirmation";
import { MEMORY_CONSENT_KIND, mentionsHealth } from "@/server/care/memory";
import type { CarePlan } from "@/server/care/service";
import { voiceChoice } from "@/server/care/settings-speech";
import { applyConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { languageFromScript, type VoiceLanguage } from "./language";
import { inVoice } from "./voice-grammar";

/**
 * Spoken setup. AVoiceAway introduces itself and asks one question at a time: language, name, age (only if the elder wants to say
 * it), how to be addressed, which voice they prefer, regular medicines, then three optional questions about the people they love, what
 * they enjoy and their usual day, whether family is already connected, and whether to share with family. It is a fixed, deterministic
 * script: no model call, nothing guessed, no name or relative is ever assumed. "Skip" is always allowed (skipping the first optional
 * question skips all three), and a wrong answer is corrected by saying no and saying it again.
 *
 * Medicines are only DRAFTS: the name (and when it was said to be taken) as the elder said it. No dose is ever asked for or inferred,
 * no reminder is created, and nothing is on the medicine list until a caregiver checks it against the prescription.
 * People, interests and routine are saved as the elder's PRIVATE memories, only after a spoken yes to "shall I remember", the same way
 * as the memory feature; health details are never kept. Sharing with family is granted only by an explicit spoken yes, by the elder.
 */
export type ObStep =
  | "language" | "name" | "name_confirm" | "age" | "address" | "voice"
  | "meds" | "meds_slot" | "meds_more"
  | "people" | "people_confirm" | "interest" | "interest_confirm" | "routine" | "routine_confirm"
  | "family" | "sharing";
export type ObDraft = { name?: string; med?: string; relation?: string; person?: string; text?: string; consent?: boolean; fast?: boolean };
export type ObState = { step: ObStep; draft?: ObDraft };

const T = (l: VoiceLanguage, te: string, hi: string, en: string) => (l === "te-IN" ? te : l === "hi-IN" ? hi : en);

const SKIP = /\b(skip|not now|later|pass|next|rather not|no thanks|don'?t want|prefer not|nahi batana|chhodo|rehne do|vaddu|vadhu)\b|వద్దు|చెప్పను|తర్వాత|వదిలేయండి|ఇప్పుడు వద్దు|छोड़|छोड़ो|अभी नहीं|रहने दो|नहीं बताना|बाद में/iu;
const NONE = /\b(none|nothing|no medicines?|no tablets?|don'?t take any|not taking any|nahi leta|nahi leti|koi nahi)\b|లేవు|ఏమీ లేవు|వేసుకోను|कोई नहीं|कुछ नहीं|नहीं लेती|नहीं लेता/iu;
const LANGS: [VoiceLanguage, RegExp][] = [
  ["te-IN", /telugu|తెలుగు|तेलुगु|तेलुगू/iu],
  ["hi-IN", /hindi|హిందీ|हिन्दी|हिंदी/iu],
  ["en-IN", /english|ఇంగ్లీష్|ఇంగ్లీషు|ఇంగ్లిష్|अंग्रेज़ी|अंग्रेजी|angrezi/iu],
];
const SLOTS: [string, RegExp][] = [
  ["morning", /morning|subah|ubhayam|ఉదయం|సుబహ|सुबह/iu],
  ["afternoon", /afternoon|noon|lunch|dopahar|madhyahnam|మధ్యాహ్నం|दोपहर/iu],
  ["evening", /evening|shaam|sayantram|సాయంత్రం|शाम/iu],
  ["night", /night|bedtime|raat|ratri|రాత్రి|रात/iu],
];

// A yes at the start of an answer ("అవును, రత్నం", "yes it's Ravi"), with what follows still to be read.
const AFFIRM_LEAD = /^\s*(?:అవును|అవునండి|అవ్ను|ఔను|హా|yes|yeah|avunu|haan|ha|हाँ|हां|जी हाँ|जी हां)(?=[\s,.!।]|$)[\s,.!।]*(?:అండి|గారు|ji|जी)?[\s,.!।]*/iu;
const NAME_LEAD =/^(?:my name is|my name'?s|i am|i'?m|this is|call me|you can call me|it'?s|na peru|naa peru|mera naam|नमस्ते,?\s*)\s+|^(?:నా పేరు|నేను|నన్ను)\s+|^(?:मेरा नाम|मैं|मुझे)\s+/iu;
const NAME_TAIL = /\s+(?:garu|gaaru|ji|amma|అని పిలవండి|అండి|గారు|है|हूँ|हूं|कहिए|बुलाइए|says?|please)\.?$/iu;

/** The name a person says, or null if it does not look like one. Always read back and confirmed before it is kept. */
const NOT_A_NAME = /(?:^|\s)(?:call|calling|tell|say|speak|that|this|those)(?:\s|$)|పిలు|పిలి|పిలవ|చెప్పు|బులా|बुला|कहो|पुकार|^(?:ఆ|ఈ|वो|यह)\s/iu;
export function extractName(text: string): string | null {
  let t = text.normalize("NFC").trim().replace(/[.,!?।"“”]/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(NAME_LEAD, "").replace(NAME_TAIL, "").trim();
  t = t.replace(/\s+(?:అని|అంటారు|అంటారండి|है|हूँ|हूं|कहते हैं|please)$/iu, "").trim();
  const parts = t.split(" ").filter(Boolean);
  if (parts.length === 0 || parts.length > 3 || t.length > 40) return null;
  if (/\d/.test(t) || !/^[\p{L}\p{M}' .-]+$/u.test(t)) return null;
  // A sentence about someone ("call that Subbarao", "ఆ సుబ్బారావుని పిలు") is a request, not the elder's name: ask again instead of saving it.
  if (NOT_A_NAME.test(t)) return null;
  return parts.map((p) => (/^[a-z]/.test(p) ? p[0].toUpperCase() + p.slice(1) : p)).join(" ");
}

export function extractAge(text: string): number | null {
  const m = text.normalize("NFC").match(/\b(\d{2,3})\b/);
  const n = m ? Number(m[1]) : NaN;
  return n >= 30 && n <= 120 ? n : null;
}

export function extractAddress(text: string): "respectful" | "amma" | "nanna" | null {
  if (/amma|అమ్మ|अम्मा/iu.test(text)) return "amma";
  if (/nanna|nannagaru|నాన్న|नन्ना|नान्ना/iu.test(text)) return "nanna";
  if (/respect|garu|gaaru|\bji\b|name|గారు|జీ|जी|नाम|आदर|सम्मान/iu.test(text)) return "respectful";
  return null;
}

export function extractSlots(text: string): string[] {
  return SLOTS.filter(([, re]) => re.test(text)).map(([s]) => s);
}

const MED_LEAD = /^(?:i (?:take|am taking|use)|i'?m taking|(?:the )?(?:tablet|medicine|pill) (?:called|is|named)|it'?s|it is|my medicine is|मैं|मेरी दवा|दवा का नाम|నేను|నా మందు|మందు పేరు)\s+/iu;
const MED_TAIL = /\s+(?:tablet|tablets|pill|pills|medicine|capsule|syrup|వేసుకుంటాను|టాబ్లెట్|మందు|लेती हूँ|लेता हूँ|की गोली|गोली|दवा)\.?$/iu;
export function extractMedicineName(text: string): string | null {
  let t = text.normalize("NFC").trim().replace(/[.,!?।"“”]/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(MED_LEAD, "").replace(MED_TAIL, "").trim();
  const parts = t.split(" ").filter(Boolean);
  if (parts.length === 0 || parts.length > 4 || t.length > 40 || /\d/.test(t)) return null;
  return t;
}

// ── people: "my daughter Name" → relationship + name, both exactly as said (the relationship word is kept in the elder's own language) ──
const RELATIONS = /\b(daughter|son|wife|husband|grandson|granddaughter|grandchildren|brother|sister|friend|neighbou?r|mother|father|nephew|niece|beti|beta|pota|poti|koothuru|kodalu|kodukku|manavadu|manavaralu)\b|కూతురు|కొడుకు|మనవడు|మనవరాలు|భార్య|భర్త|అన్న|తమ్ముడు|అక్క|చెల్లి|స్నేహితుడు|స్నేహితురాలు|బెటి|बेटी|बेटा|पोता|पोती|नाती|नातिन|पत्नी|पति|भाई|बहन|दोस्त|पड़ोसी/iu;
const PERSON_FILLER = /^(?:my|is|named|called|name|her|his|their|and|the|a|of|పేరు|నా|ఆమె|అతని|మా|का|नाम|मेरी|मेरा|मेरे|है|हैं|की|के)$/iu;
export function extractPerson(text: string): { relation: string; person: string } | null {
  const t = text.normalize("NFC").replace(/[.,!?।"“”]/g, " ").replace(/\s+/g, " ").trim();
  const m = RELATIONS.exec(t);
  if (!m) return null;
  const relation = m[0];
  const rest = (t.slice(0, m.index) + " " + t.slice(m.index + relation.length)).split(" ").filter((w) => w && !PERSON_FILLER.test(w));
  if (rest.length === 0 || rest.length > 2 || rest.some((w) => /\d/.test(w) || !/^[\p{L}\p{M}'-]+$/u.test(w))) return null;
  const person = rest.map((p) => (/^[a-z]/.test(p) ? p[0].toUpperCase() + p.slice(1) : p)).join(" ");
  return { relation: relation.toLowerCase(), person };
}

/** A few words about what they enjoy or do each day: short, plain, and never health. Read back before it is kept. */
export function extractShortText(text: string, maxWords: number): string | null {
  const t = text.normalize("NFC").trim().replace(/[.,!?।"“”]/g, " ").replace(/\s+/g, " ").trim();
  const words = t.split(" ").filter(Boolean);
  if (words.length === 0 || words.length > maxWords || t.length > 60 || /\d{3,}/.test(t) || mentionsHealth(t)) return null;
  return t;
}

const SLOT_WORD: Record<string, [string, string, string]> = {
  morning: ["ఉదయం", "सुबह", "morning"],
  afternoon: ["మధ్యాహ్నం", "दोपहर", "afternoon"],
  evening: ["సాయంత్రం", "शाम", "evening"],
  night: ["రాత్రి", "रात", "night"],
};
const slotText = (l: VoiceLanguage, slots: string[]) => slots.map((s) => SLOT_WORD[s][l === "te-IN" ? 0 : l === "hi-IN" ? 1 : 2]).join(l === "en-IN" ? " and " : ", ");

const PRIVATE_NOTE = (l: VoiceLanguage) =>
  T(l, "అవి మీ దగ్గరే ఉంటాయి, కుటుంబానికి కనిపించవు, ఎప్పుడైనా మర్చిపోమని చెప్పవచ్చు. ", "वह सिर्फ़ आपके पास रहेगा, परिवार को नहीं दिखेगा, और आप कभी भी भुलाने को कह सकते हैं। ", "It stays with you, your family can't see it, and you can ask me to forget it any time. ");

/** What AVoiceAway says at the start of each step. Written in the feminine default; the chosen voice adjusts it (see inVoice). */
export function promptFor(step: ObStep, l: VoiceLanguage, draft?: ObDraft): string {
  switch (step) {
    case "language":
      return T(
        l,
        "నమస్కారం అండి! నేను ఎ వాయిస్ అవే. మీతో మాట్లాడటానికి ఉన్న ఒక కంప్యూటర్ సహాయకురాలిని. ముందుగా చెప్పండి, మీకు ఏ భాషలో మాట్లాడటం సౌకర్యంగా ఉంటుంది: తెలుగు, హిందీ, లేదా ఇంగ్లీష్?",
        "नमस्ते जी! मैं ए वॉइस अवे हूँ, आपसे बात करने के लिए बनी एक कंप्यूटर सहायक। सबसे पहले बताइए, आप किस भाषा में बात करना चाहेंगे: तेलुगु, हिन्दी या अंग्रेज़ी?",
        "Hello! I'm AVoiceAway, a computer assistant you can simply talk to. First, which language would you like to talk in: Telugu, Hindi or English?",
      );
    case "name":
      return T(l, "మిమ్మల్ని ఏమని పిలవమంటారు అండి? మీ పేరు చెప్పండి.", "मैं आपको किस नाम से बुलाऊँ जी? अपना नाम बताइए।", "What should I call you? Please tell me your name.");
    case "name_confirm":
      return T(l, `మీ పేరు ${draft?.name} కదండీ?`, `आपका नाम ${draft?.name} है, सही?`, `I heard ${draft?.name}. Is that right?`);
    case "age":
      return T(l, "మీ వయసు చెప్పగలరా అండి? చెప్పడం ఇష్టం లేకపోతే పర్వాలేదు, “వద్దు” అనండి.", "अगर आप बताना चाहें तो अपनी उम्र बताइए जी। नहीं बताना हो तो “छोड़ो” कह दीजिए।", "If you're comfortable, tell me your age. Or just say skip.");
    case "address":
      return T(l, "నేను మిమ్మల్ని ఎలా పిలిస్తే బాగుంటుంది అండి? పేరు పెట్టి గౌరవంగా పిలవనా, “అమ్మా” అనా, లేక “నాన్నగారు” అనా?", "मैं आपको कैसे बुलाऊँ जी: नाम के साथ “जी” लगाकर, “अम्मा”, या “नन्ना”?", "How would you like me to address you: by name with respect, as “Amma”, or as “Nanna”?");
    case "voice":
      return T(l, "నేను ఆడ గొంతుతో మాట్లాడనా అండి, లేక మగ గొంతుతోనా?", "मैं महिला की आवाज़ में बोलूँ या पुरुष की आवाज़ में?", "Would you like me to speak in a woman's voice or a man's voice?");
    case "meds":
      return T(
        l,
        "మీరు రోజూ వేసుకునే మందులు ఏమైనా ఉన్నాయా అండి? ఒక్కో మందు పేరు చెప్పండి. లేకపోతే “లేవు” అనండి. నేను పేరు మాత్రమే రాసుకుంటాను. మోతాదు మీ కుటుంబం ప్రిస్క్రిప్షన్ చూసి సరిచేస్తారు.",
        "क्या आप रोज़ कोई दवा लेते हैं? एक-एक करके दवा का नाम बताइए जी, और कोई नहीं है तो “कोई नहीं” कह दीजिए। मैं सिर्फ़ नाम लिखूँगी; मात्रा आपके घर वाले पर्चा देखकर भरेंगे।",
        "Do you take any regular medicines? Tell me one name at a time, or say none. I only write down the name; your family will check the dose against your prescription.",
      );
    case "meds_slot":
      return T(l, `${draft?.med} ఎప్పుడు వేసుకుంటారు అండి? ఉదయమా, మధ్యాహ్నమా, సాయంత్రమా, రాత్రా? ఒకటి కంటే ఎక్కువ అయినా చెప్పవచ్చు.`, `${draft?.med} आप कब लेते हैं जी: सुबह, दोपहर, शाम या रात? एक से ज़्यादा भी बता सकते हैं।`, `When do you usually take ${draft?.med}: morning, afternoon, evening or night? You can say more than one.`);
    case "meds_more":
      return T(l, "ఇంకా ఏదైనా మందు ఉందా అండి?", "कोई और दवा भी है क्या?", "Is there another medicine?");
    case "people":
      return T(
        l,
        "మీకు బాగా దగ్గరైన వాళ్ల గురించి చెప్పండి అండి. ఉదాహరణకు “నా కూతురు” అని, ఆమె పేరుతో సహా. చెప్పడం ఇష్టం లేకపోతే “వద్దు” అనండి.",
        "जो लोग आपके बहुत करीब हैं, उनके बारे में बताइए जी। जैसे “मेरी बेटी” और उसका नाम। नहीं बताना हो तो “छोड़ो” कह दीजिए।",
        "Tell me about someone close to you, for example “my daughter” and her name. Or say skip.",
      );
    case "people_confirm":
      return T(
        l,
        `${draft?.consent ? "" : "మీరు చెప్పినవి నేను గుర్తు పెట్టుకోగలను. " + PRIVATE_NOTE(l)}గుర్తు పెట్టుకోమంటారా: ${draft?.relation}, ${draft?.person}?`,
        `${draft?.consent ? "" : "आप जो बताएँगे वह याद रखा जा सकता है। " + PRIVATE_NOTE(l)}याद रख लें: ${draft?.relation}, ${draft?.person}?`,
        `${draft?.consent ? "" : "I can remember things you tell me. " + PRIVATE_NOTE(l)}Shall I remember: ${draft?.relation}, ${draft?.person}?`,
      );
    case "interest":
      return T(l, "మీకు ఏం చేయడం ఇష్టం అండి? పాటలు వినడమా, వంట చేయడమా, లేక ఏదైనా టీవీ కార్యక్రమమా? ఒక్కటి చెప్పండి.", "आपको क्या करना अच्छा लगता है जी? जैसे गाने सुनना, खाना बनाना या कोई टीवी कार्यक्रम। कोई एक बताइए।", "What do you enjoy? For example music, cooking or a TV show. Just one thing.");
    case "interest_confirm":
      return T(
        l,
        `${draft?.consent ? "" : "మీరు చెప్పినవి నేను గుర్తు పెట్టుకోగలను. " + PRIVATE_NOTE(l)}గుర్తు పెట్టుకోమంటారా: ${draft?.text}?`,
        `${draft?.consent ? "" : "आप जो बताएँगे वह याद रखा जा सकता है। " + PRIVATE_NOTE(l)}याद रख लें: ${draft?.text}?`,
        `${draft?.consent ? "" : "I can remember things you tell me. " + PRIVATE_NOTE(l)}Shall I remember: ${draft?.text}?`,
      );
    case "routine":
      return T(l, "రోజూ మీరు తప్పకుండా చేసే పని ఒకటి చెప్పండి అండి, ఉదాహరణకు ఉదయం నడక.", "आप रोज़ जो एक काम ज़रूर करते हैं, वह बताइए जी, जैसे सुबह की सैर।", "Tell me one thing you do most days, for example a morning walk.");
    case "routine_confirm":
      return T(
        l,
        `${draft?.consent ? "" : "మీరు చెప్పినవి నేను గుర్తు పెట్టుకోగలను. " + PRIVATE_NOTE(l)}గుర్తు పెట్టుకోమంటారా: ${draft?.text}?`,
        `${draft?.consent ? "" : "आप जो बताएँगे वह याद रखा जा सकता है। " + PRIVATE_NOTE(l)}याद रख लें: ${draft?.text}?`,
        `${draft?.consent ? "" : "I can remember things you tell me. " + PRIVATE_NOTE(l)}Shall I remember: ${draft?.text}?`,
      );
    case "family":
      return T(l, "మీ కుటుంబ సభ్యులు ఇప్పటికే మీ ఫోన్‌కి కనెక్ట్ అయ్యారా అండి?", "क्या आपके घर वाले पहले से आपके फ़ोन से जुड़े हुए हैं जी?", "Is your family already connected to your phone?");
    case "sharing":
      return T(
        l,
        "మీ మందుల గురించి, మీ ఆరోగ్యం గురించి మీరు నాకు చెప్పినవి మీ కుటుంబంతో పంచుకోవచ్చా అండి? మీ గొంతును నేను రికార్డు చేయను. మీరు ఎప్పుడైనా ఆపమని చెప్పవచ్చు. చెప్పండి, అవునా, కాదా?",
        "आपने मुझे अपनी दवाओं और सेहत के बारे में जो बताया, क्या मैं उसे आपके घर वालों को दिखा सकती हूँ जी? मैं आपकी आवाज़ रिकॉर्ड नहीं करती। आप कभी भी रोकने को कह सकते हैं। बताइए, हाँ या नहीं?",
        "May I share what you tell me about your medicines and how you feel with your family? I don't record your voice, and you can stop any time. Yes or no?",
      );
  }
}

export const FINISH = (l: VoiceLanguage, shared: boolean) =>
  T(
    l,
    `సరే అండి, అంతా సిద్ధం! ${shared ? "మీరు చెప్పినవి మీ కుటుంబంతో పంచుకుంటాను." : "ఇప్పుడు ఏదీ పంచుకోవడం లేదు."} మీ కుటుంబం గురించి, మీ ఇష్టాల గురించి ఎప్పుడైనా చెప్పవచ్చు. ఇప్పుడు హాయిగా మాట్లాడుకుందాం. ఈ రోజు ఎలా గడుస్తోంది అండి?`,
    `ठीक है, सब तैयार है। ${shared ? "आपकी बताई बातें परिवार को दिखेंगी।" : "अभी कुछ भी साझा नहीं किया जा रहा।"} अपने परिवार या पसंद के बारे में आप कभी भी बता सकते हैं। अब आराम से बात करते हैं। आज का दिन कैसा चल रहा है जी?`,
    `All set. ${shared ? "What you tell me will be shared with your family." : "Nothing is being shared for now."} You can tell me about your family and what you enjoy any time. Now just talk to me: how is your day going?`,
  );

export type ObContext = { actor: SessionUser; language: VoiceLanguage; transcript: string; state: ObState; voice?: "female" | "male" };

type Step = { text: string; next: ObState | null; apply?: (tx: Tx) => Promise<void>; language?: VoiceLanguage; voice?: "female" | "male" };

const rememberPrivately = (actor: SessionUser, kind: "family" | "interest" | "routine", label: string, value: string) => async (tx: Tx) => {
  // The spoken yes just given is the elder's own consent to keep these private memories; the record is the same one the memory feature uses.
  await tx.insert(schema.consents).values({ householdId: actor.householdId, elderId: actor.userId, kind: MEMORY_CONSENT_KIND, textVersion: "2026-11-29.memory.v1" }).onConflictDoNothing();
  await tx
    .insert(schema.elderMemories)
    .values({ householdId: actor.householdId, elderId: actor.userId, kind, label, value })
    .onConflictDoUpdate({ target: [schema.elderMemories.elderId, schema.elderMemories.kind, schema.elderMemories.label], set: { value, updatedAt: new Date() } });
  await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "memory.saved", payload: { kind } }); // kind only, never the words
};

/** One answer in, one reply out. `language` on the result is the language the reply (and from now on the conversation) is in. */
export function stepOnboarding(ctx: ObContext): Step {
  const s = rawStep(ctx);
  const voice = s.voice ?? ctx.voice ?? "female";
  const lang = s.language ?? languageFromScript(s.text) ?? ctx.language;
  return { ...s, text: inVoice(s.text, lang, voice) };
}

function rawStep({ actor, language, transcript, state, voice }: ObContext): Step {
  const l = language;
  const say = transcript.normalize("NFC");
  const yn = detectConfirmation(say);
  const skip = SKIP.test(say) && !yn;
  const set = (patch: Partial<typeof schema.users.$inferInsert>) => async (tx: Tx) => {
    await tx.update(schema.users).set(patch).where(eq(schema.users.id, actor.userId));
  };
  // Keep what was already learned in this setup (for example that memory consent was given), and add the new facts.
  // Demonstration setup (draft.fast, set only for the three-panel experience): language, name and age, then straight to the sharing question.
  const afterAge: ObStep = state.draft?.fast ? "sharing" : "address";
  const go = (step: ObStep, draft?: ObDraft): ObState => ({ step, draft: { ...(state.draft?.consent ? { consent: true } : {}), ...(state.draft?.fast ? { fast: true } : {}), ...draft } });
  const consent = Boolean(state.draft?.consent);

  switch (state.step) {
    case "language": {
      const named = LANGS.filter(([, re]) => re.test(say));
      const chosen = named.length === 1 ? named[0][0] : named.length === 0 ? l : null;
      if (!chosen) return { text: promptFor("language", l), next: state };
      return {
        text: `${T(chosen, "సరే, తెలుగులో మాట్లాడుకుందాం.", "ठीक है, हम हिन्दी में बात करेंगे।", "Lovely, we'll talk in English.")} ${promptFor("name", chosen)}`,
        next: go("name"),
        language: chosen,
        apply: set({ preferredLanguage: chosen, uiLanguage: chosen }),
      };
    }
    case "name": {
      if (skip) return { text: `${T(l, "సరే.", "ठीक है।", "No problem.")} ${promptFor("age", l)}`, next: go("age") };
      const name = extractName(say);
      if (!name) return { text: T(l, "క్షమించండి, పేరు సరిగ్గా వినిపించలేదు. మళ్ళీ చెప్పండి.", "माफ़ कीजिए, नाम साफ़ नहीं सुनाई दिया। फिर से बताइए।", "Sorry, I didn't catch the name. Please say it again."), next: state };
      return { text: promptFor("name_confirm", l, { name }), next: go("name_confirm", { name }) };
    }
    case "name_confirm": {
      const pending = state.draft?.name ?? "";
      // Elders answer "is your name Ratnam?" with "yes, Ratnam" or simply say the name again. Both mean yes: re-asking about the
      // same name is what looped. Only a plain no, or a different name (a correction, asked once), does not keep it.
      const samePending = (n: string | null) => Boolean(n && pending && n.toLowerCase() === pending.toLowerCase());
      const afterYes = AFFIRM_LEAD.test(say) ? say.replace(AFFIRM_LEAD, "").trim() : null;
      const yes = yn === "yes" || samePending(extractName(say)) || (afterYes !== null && (afterYes === "" || samePending(extractName(afterYes))));
      if (yes && pending) {
        const name = pending;
        return { text: `${T(l, `బాగుంది, ${name}.`, `अच्छा, ${name}।`, `Lovely, ${name}.`)} ${promptFor("age", l)}`, next: go("age"), apply: set({ preferredName: name, displayName: name }) };
      }
      // "No, my name is Lakshmi": the no is dropped and the corrected name is read back once.
      const corrected = say.replace(/^\s*(?:కాదు|కాదండి|no|nahi|nahin|नहीं)(?=[\s,.!।]|$)[\s,.!।]*(?:అండి|ji|जी)?[\s,.!।]*/iu, "").trim();
      const other = corrected !== say.trim() ? (corrected ? extractName(corrected) : null) : yn === "no" ? null : extractName(say);
      if (other) return { text: promptFor("name_confirm", l, { name: other }), next: go("name_confirm", { name: other }) };
      return { text: T(l, "సరే, మీ పేరు మళ్ళీ చెప్పండి.", "ठीक है, अपना नाम फिर से बताइए।", "All right, please tell me your name again."), next: go("name") };
    }
    case "age": {
      if (skip) return { text: `${T(l, "సరే, చెప్పక్కర్లేదు.", "ठीक है, ज़रूरी नहीं।", "That's fine, no need.")} ${promptFor(afterAge, l)}`, next: go(afterAge) };
      const age = extractAge(say);
      if (!age) return { text: T(l, "వయసు అంకెల్లో చెప్పండి, లేదా “వద్దు” అనండి.", "उम्र अंकों में बताइए, या “छोड़ो” कहिए।", "Please say your age as a number, or say skip."), next: state };
      return { text: `${T(l, "సరే, నోట్ చేసుకున్నాను.", "ठीक है, मैंने लिख लिया।", "Thank you, I've noted it.")} ${promptFor(afterAge, l)}`, next: go(afterAge), apply: set({ ageYears: age }) };
    }
    case "address": {
      const a = skip ? "respectful" : extractAddress(say);
      if (!a) return { text: T(l, "“అమ్మా”, “నాన్నగారు”, లేదా “పేరుతో గౌరవంగా” అని చెప్పండి.", "“अम्मा”, “नन्ना” या “नाम और जी” में से बताइए।", "Please say “Amma”, “Nanna”, or “by name with respect”."), next: state };
      const said = a === "amma" ? T(l, "అమ్మా", "अम्मा", "Amma") : a === "nanna" ? T(l, "నాన్నగారు", "नन्ना", "Nanna") : T(l, "గౌరవంగా పేరుతో", "नाम और जी के साथ", "by name, with respect");
      return { text: `${T(l, `సరే, మిమ్మల్ని ${said} అని పిలుస్తాను.`, `ठीक है, मैं आपको ${said} कहूँगी।`, `All right, I'll call you ${said}.`)} ${promptFor("voice", l)}`, next: go("voice"), apply: set({ companionAddress: a }) };
    }
    case "voice": {
      const v = skip ? (voice ?? "female") : voiceChoice(say);
      if (!v) return { text: promptFor("voice", l), next: state };
      const said = v === "male" ? T(l, "మగ గొంతులో", "पुरुष की आवाज़ में", "a man's voice") : T(l, "ఆడ గొంతులో", "महिला की आवाज़ में", "a woman's voice");
      return { text: `${T(l, `సరే, ఇకపై ${said} మాట్లాడతాను.`, `ठीक है, अब मैं ${said} बोलूँगी।`, `All right, I'll speak in ${said}.`)} ${promptFor("meds", l)}`, next: go("meds"), voice: v, apply: set({ companionVoice: v }) };
    }
    case "meds": {
      if (skip || NONE.test(say) || yn === "no") return { text: `${T(l, "సరే.", "ठीक है।", "All right.")} ${promptFor("people", l)}`, next: go("people") };
      const med = extractMedicineName(say);
      if (!med) return { text: T(l, "మందు పేరు మాత్రమే చెప్పండి, లేదా “లేవు” అనండి.", "सिर्फ़ दवा का नाम बताइए, या “कोई नहीं” कहिए।", "Please say just the name of the medicine, or say none."), next: state };
      return { text: promptFor("meds_slot", l, { med }), next: go("meds_slot", { med }) };
    }
    case "meds_slot": {
      const med = state.draft?.med ?? "";
      const slots = skip ? [] : extractSlots(say);
      if (!skip && slots.length === 0) return { text: promptFor("meds_slot", l, { med }), next: state };
      const when = slots.length ? slotText(l, slots) : "";
      return {
        text: T(
          l,
          `${med}ను డ్రాఫ్ట్‌గా రాసుకున్నాను${when ? `, ${when}` : ""}. మీ కుటుంబం ప్రిస్క్రిప్షన్‌తో సరిచూసే వరకు నేను గుర్తు చేయను. ఇంకా మందు ఉందా?`,
          `मैंने ${med} को ड्राफ़्ट के रूप में लिखा${when ? `, ${when}` : ""}। जब तक आपका परिवार पर्चे से मिला न ले, मैं याद नहीं दिलाऊँगी। कोई और दवा भी है क्या?`,
          `I've written ${med} down as a draft${when ? `, ${when}` : ""}. I won't remind you until your family checks it against your prescription. Is there another medicine?`,
        ),
        next: go("meds_more"),
        apply: async (tx) => {
          // Saying the same medicine twice (a retry, a correction) keeps one draft, never two.
          const open = await tx.select({ name: schema.medicationDrafts.heardName }).from(schema.medicationDrafts).where(and(eq(schema.medicationDrafts.elderId, actor.userId), eq(schema.medicationDrafts.status, "draft")));
          if (open.some((d) => d.name.toLowerCase() === med.toLowerCase())) return;
          await tx.insert(schema.medicationDrafts).values({ householdId: actor.householdId, elderId: actor.userId, heardName: med, heardSlots: slots });
          await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "medication.draft_created", payload: {} });
        },
      };
    }
    case "meds_more": {
      if (yn === "yes") return { text: T(l, "సరే, తర్వాతి మందు పేరు చెప్పండి.", "ठीक है, अगली दवा का नाम बताइए।", "Go ahead, tell me the next medicine."), next: go("meds") };
      return { text: `${T(l, "సరే.", "ठीक है।", "All right.")} ${promptFor("people", l)}`, next: go("people") };
    }
    case "people": {
      // Skipping this first optional question skips all three: setup stays short for anyone who prefers that.
      if (skip) return { text: `${T(l, "సరే, తర్వాత చెప్పవచ్చు.", "ठीक है, बाद में बता सकते हैं।", "That's fine, you can tell me later.")} ${promptFor("family", l)}`, next: go("family") };
      const p = extractPerson(say);
      if (!p) return { text: T(l, "“నా కూతురు” అని, ఆమె పేరుతో చెప్పండి, లేదా “వద్దు” అనండి.", "जैसे “मेरी बेटी” और उसका नाम बताइए, या “छोड़ो” कहिए।", "Please say it like “my daughter” and her name, or say skip."), next: state };
      return { text: promptFor("people_confirm", l, { relation: p.relation, person: p.person, consent }), next: go("people_confirm", { relation: p.relation, person: p.person }) };
    }
    case "people_confirm": {
      const d = state.draft;
      if (yn === "yes" && d?.relation && d.person) {
        return { text: `${T(l, "సరే, గుర్తు పెట్టుకున్నాను.", "ठीक है, याद रख लिया।", "Okay, I'll remember that.")} ${promptFor("interest", l)}`, next: go("interest", { consent: true }), apply: rememberPrivately(actor, "family", d.relation, d.person) };
      }
      return { text: `${T(l, "సరే, ఏమీ గుర్తు పెట్టుకోలేదు.", "ठीक है, कुछ याद नहीं रखा।", "Okay, I haven't kept anything.")} ${promptFor("interest", l)}`, next: go("interest") };
    }
    case "interest": {
      if (skip) return { text: `${T(l, "సరే.", "ठीक है।", "All right.")} ${promptFor("routine", l)}`, next: go("routine") };
      const text = extractShortText(say, 6);
      if (!text) return { text: T(l, "ఒక్క విషయం, కొన్ని పదాల్లో చెప్పండి, లేదా “వద్దు” అనండి.", "कोई एक बात, कुछ शब्दों में बताइए, या “छोड़ो” कहिए।", "Just one thing, in a few words, or say skip."), next: state };
      return { text: promptFor("interest_confirm", l, { text, consent }), next: go("interest_confirm", { text }) };
    }
    case "interest_confirm": {
      const t = state.draft?.text;
      if (yn === "yes" && t) return { text: `${T(l, "సరే, గుర్తు పెట్టుకున్నాను.", "ठीक है, याद रख लिया।", "Okay, I'll remember that.")} ${promptFor("routine", l)}`, next: go("routine", { consent: true }), apply: rememberPrivately(actor, "interest", t, "interest") };
      return { text: `${T(l, "సరే, ఏమీ గుర్తు పెట్టుకోలేదు.", "ठीक है, कुछ याद नहीं रखा।", "Okay, I haven't kept anything.")} ${promptFor("routine", l)}`, next: go("routine") };
    }
    case "routine": {
      if (skip) return { text: `${T(l, "సరే.", "ठीक है।", "All right.")} ${promptFor("family", l)}`, next: go("family") };
      const text = extractShortText(say, 8);
      if (!text) return { text: T(l, "రోజూ చేసే ఒక పని, కొన్ని పదాల్లో చెప్పండి, లేదా “వద్దు” అనండి.", "रोज़ की कोई एक बात, कुछ शब्दों में बताइए, या “छोड़ो” कहिए।", "One thing you do most days, in a few words, or say skip."), next: state };
      return { text: promptFor("routine_confirm", l, { text, consent }), next: go("routine_confirm", { text }) };
    }
    case "routine_confirm": {
      const t = state.draft?.text;
      if (yn === "yes" && t) return { text: `${T(l, "సరే, గుర్తు పెట్టుకున్నాను.", "ठीक है, याद रख लिया।", "Okay, I'll remember that.")} ${promptFor("family", l)}`, next: go("family", { consent: true }), apply: rememberPrivately(actor, "routine", t, "daily routine") };
      return { text: `${T(l, "సరే, ఏమీ గుర్తు పెట్టుకోలేదు.", "ठीक है, कुछ याद नहीं रखा।", "Okay, I haven't kept anything.")} ${promptFor("family", l)}`, next: go("family") };
    }
    case "family": {
      const text =
        yn === "yes"
          ? T(l, "మంచిది. వాళ్ళు మీరు పంచుకున్నవి మాత్రమే చూడగలరు.", "अच्छा। वे सिर्फ़ वही देख सकेंगे जो आप साझा करेंगे।", "Good. They can only see what you choose to share.")
          : yn === "no"
            ? T(l, "సరే. మీ కుటుంబం ఒక కోడ్ ఇస్తే ఆ కోడ్‌తో కనెక్ట్ అవ్వవచ్చు; నేను ఎవరినీ నా అంతట చేర్చలేను.", "ठीक है। आपका परिवार एक कोड देकर जुड़ सकता है; मैं अपने आप किसी को नहीं जोड़ सकती।", "That's fine. Your family can connect with a code they give you; I can't add anyone myself.")
            : T(l, "సరే.", "ठीक है।", "All right.");
      return { text: `${text} ${promptFor("sharing", l)}`, next: go("sharing") };
    }
    case "sharing": {
      if (yn !== "yes" && yn !== "no" && !skip) return { text: promptFor("sharing", l), next: state };
      const share = yn === "yes";
      return {
        text: FINISH(l, share),
        next: null,
        apply: async (tx) => {
          if (share) await applyConsent(tx, actor, true);
          await tx.update(schema.users).set({ onboardedAt: new Date(), voiceOnboarding: null }).where(eq(schema.users.id, actor.userId));
        },
      };
    }
  }
}

export async function loadOnboarding(elderId: string): Promise<{ state: ObState | null; onboarded: boolean; language: VoiceLanguage; voice: "female" | "male" }> {
  const [u] = await getDb().select({ s: schema.users.voiceOnboarding, at: schema.users.onboardedAt, lang: schema.users.preferredLanguage, voice: schema.users.companionVoice }).from(schema.users).where(eq(schema.users.id, elderId)).limit(1);
  const lang = (["te-IN", "hi-IN", "en-IN"] as const).find((x) => x === u?.lang) ?? "te-IN";
  const state = u?.s && typeof u.s === "object" && "step" in u.s ? (u.s as ObState) : null;
  return { state, onboarded: Boolean(u?.at), language: lang, voice: u?.voice === "male" ? "male" : "female" };
}

/** The turn plan for an answer given during setup. Writes happen in the turn's own transaction, with the new setup state. */
export function planOnboarding(ctx: ObContext): { plan: CarePlan; language: VoiceLanguage } {
  const s = stepOnboarding(ctx);
  const plan: CarePlan = {
    reply: { text: s.text, mode: "ask", emotion: "warm" },
    outcome: { kind: s.next ? "noted" : "recorded", detail: { what: "onboarding", step: ctx.state.step, next: s.next?.step ?? null, ...(s.voice ? { voice: s.voice } : {}) } },
    apply: async (tx) => {
      await s.apply?.(tx);
      if (s.next) await tx.update(schema.users).set({ voiceOnboarding: s.next }).where(eq(schema.users.id, ctx.actor.userId));
    },
  };
  return { plan, language: s.language ?? ctx.language };
}

/**
 * Starts (or resumes) spoken setup: stores the current question as an assistant turn so the client speaks it like any reply.
 * Returns null when setup is already finished. Safe to call again: a repeat just asks the current question again.
 */
export async function startOnboarding(actor: SessionUser): Promise<{ turnId: string; text: string; language: VoiceLanguage } | null> {
  const db = getDb();
  const cur = await loadOnboarding(actor.userId);
  if (cur.onboarded) return null;
  const state: ObState = cur.state ?? { step: "language" };
  const text = inVoice(promptFor(state.step, cur.language, state.draft), cur.language, cur.voice);
  const language = languageFromScript(text) ?? "en-IN";
  return db.transaction(async (tx) => {
    if (!cur.state) await tx.update(schema.users).set({ voiceOnboarding: state }).where(eq(schema.users.id, actor.userId));
    const [turn] = await tx
      .insert(schema.conversationTurns)
      .values({ householdId: actor.householdId, elderId: actor.userId, role: "assistant", text, language, mode: "ask", emotion: "warm" })
      .returning({ id: schema.conversationTurns.id });
    return { turnId: turn.id, text, language };
  });
}
