import { and, eq } from "drizzle-orm";
import type { SessionUser, Tx } from "@/server/auth/sessions";
import { detectConfirmation } from "@/server/care/confirmation";
import type { CarePlan } from "@/server/care/service";
import { applyConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { languageFromScript, type VoiceLanguage } from "./language";

/**
 * Spoken setup. AVoiceAway introduces itself and asks one question at a time: language, name, age (only if the elder wants to say
 * it), how to be addressed, regular medicines, whether family is already connected, and whether to share with family. It is a fixed,
 * deterministic script: no model call, nothing guessed. Each answer is confirmed or visibly applied, "skip" is always allowed,
 * and a wrong answer is corrected by saying no and saying it again.
 *
 * Medicines are only DRAFTS: the name (and when it was said to be taken) as the elder said it. No dose is ever asked for or inferred,
 * no reminder is created, and nothing is on the medicine list until a caregiver checks it against the prescription.
 * Sharing with family is granted only by an explicit spoken yes, by the elder, through the same consent record as the Sharing screen.
 */
export type ObStep = "language" | "name" | "name_confirm" | "age" | "address" | "meds" | "meds_slot" | "meds_more" | "family" | "sharing";
export type ObState = { step: ObStep; draft?: { name?: string; med?: string } };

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

const NAME_LEAD = /^(?:my name is|my name'?s|i am|i'?m|this is|call me|you can call me|it'?s|नमस्ते,?\s*)\s+|^(?:నా పేరు|నేను|నన్ను)\s+|^(?:मेरा नाम|मैं|मुझे)\s+/iu;
const NAME_TAIL = /\s+(?:garu|gaaru|ji|amma|అని పిలవండి|అండి|గారు|है|हूँ|हूं|कहिए|बुलाइए|says?|please)\.?$/iu;

/** The name a person says, or null if it does not look like one. Always read back and confirmed before it is kept. */
export function extractName(text: string): string | null {
  let t = text.normalize("NFC").trim().replace(/[.,!?।"“”]/g, " ").replace(/\s+/g, " ").trim();
  t = t.replace(NAME_LEAD, "").replace(NAME_TAIL, "").trim();
  t = t.replace(/\s+(?:అని|అంటారు|అంటారండి|है|हूँ|हूं|कहते हैं|please)$/iu, "").trim();
  const parts = t.split(" ").filter(Boolean);
  if (parts.length === 0 || parts.length > 3 || t.length > 40) return null;
  if (/\d/.test(t) || !/^[\p{L}\p{M}' .-]+$/u.test(t)) return null;
  return parts.map((p) => (/^[a-z]/.test(p) ? p[0].toUpperCase() + p.slice(1) : p)).join(" ");
}

export function extractAge(text: string): number | null {
  const m = text.normalize("NFC").match(/\b(\d{2,3})\b/);
  const n = m ? Number(m[1]) : NaN;
  return n >= 30 && n <= 120 ? n : null;
}

export function extractAddress(text: string): "respectful" | "amma" | "nanna" | null {
  if (/amma|అమ్మ|अम्मा|अम्मा/iu.test(text)) return "amma";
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

const SLOT_WORD: Record<string, [string, string, string]> = {
  morning: ["ఉదయం", "सुबह", "morning"],
  afternoon: ["మధ్యాహ్నం", "दोपहर", "afternoon"],
  evening: ["సాయంత్రం", "शाम", "evening"],
  night: ["రాత్రి", "रात", "night"],
};
const slotText = (l: VoiceLanguage, slots: string[]) => slots.map((s) => SLOT_WORD[s][l === "te-IN" ? 0 : l === "hi-IN" ? 1 : 2]).join(l === "en-IN" ? " and " : ", ");

/** What AVoiceAway says at the start of each step. */
export function promptFor(step: ObStep, l: VoiceLanguage, draft?: ObState["draft"]): string {
  switch (step) {
    case "language":
      return T(
        l,
        "నమస్కారం! నేను ఎ వాయిస్ అవే, మీతో మాట్లాడే ఒక కంప్యూటర్ సహాయకురాలిని. ముందుగా, మీరు ఏ భాషలో మాట్లాడాలనుకుంటున్నారు: తెలుగు, హిందీ, లేదా ఇంగ్లీష్?",
        "नमस्ते! मैं ए वॉइस अवे हूँ, आपसे बात करने वाली एक कंप्यूटर सहायक। सबसे पहले, आप किस भाषा में बात करना चाहेंगे: तेलुगु, हिन्दी या अंग्रेज़ी?",
        "Hello! I'm AVoiceAway, a computer assistant you can simply talk to. First, which language would you like to talk in: Telugu, Hindi or English?",
      );
    case "name":
      return T(l, "మిమ్మల్ని ఏమని పిలవాలి? మీ పేరు చెప్పండి.", "मैं आपको क्या कहकर बुलाऊँ? अपना नाम बताइए।", "What should I call you? Please tell me your name.");
    case "name_confirm":
      return T(l, `మీ పేరు ${draft?.name} అనేనా?`, `क्या आपका नाम ${draft?.name} है?`, `I heard ${draft?.name}. Is that right?`);
    case "age":
      return T(l, "మీకు ఇష్టమైతే, మీ వయసు చెప్పండి. వద్దనుకుంటే “వద్దు” అనండి.", "अगर आप चाहें तो अपनी उम्र बताइए। नहीं बताना चाहें तो “छोड़ो” कहिए।", "If you're comfortable, tell me your age. Or just say skip.");
    case "address":
      return T(l, "నేను మిమ్మల్ని ఎలా సంబోధించాలి: పేరుతో గౌరవంగా, “అమ్మా”, లేదా “నాన్నగారు”?", "मैं आपको कैसे संबोधित करूँ: नाम और “जी” के साथ, “अम्मा”, या “नन्ना”?", "How would you like me to address you: by name with respect, as “Amma”, or as “Nanna”?");
    case "meds":
      return T(
        l,
        "మీరు రోజూ వేసుకునే మందులు ఉన్నాయా? ఒక్కొక్క మందు పేరు చెప్పండి. లేకపోతే “లేవు” అనండి. నేను పేరు మాత్రమే రాసుకుంటాను; మోతాదు మీ కుటుంబం ప్రిస్క్రిప్షన్‌తో సరిచూస్తారు.",
        "क्या आप रोज़ कोई दवा लेती हैं? एक-एक दवा का नाम बताइए। नहीं हो तो “कोई नहीं” कहिए। मैं सिर्फ़ नाम लिखूँगी; मात्रा आपका परिवार पर्चे से मिलाएगा।",
        "Do you take any regular medicines? Tell me one name at a time, or say none. I only write down the name; your family will check the dose against your prescription.",
      );
    case "meds_slot":
      return T(l, `${draft?.med} ఎప్పుడు వేసుకుంటారు: ఉదయం, మధ్యాహ్నం, సాయంత్రం, లేదా రాత్రి? ఒకటి కంటే ఎక్కువ చెప్పవచ్చు.`, `${draft?.med} आप कब लेती हैं: सुबह, दोपहर, शाम या रात? एक से ज़्यादा भी बता सकती हैं।`, `When do you usually take ${draft?.med}: morning, afternoon, evening or night? You can say more than one.`);
    case "meds_more":
      return T(l, "ఇంకా ఏదైనా మందు ఉందా?", "क्या कोई और दवा है?", "Is there another medicine?");
    case "family":
      return T(l, "మీ కుటుంబ సభ్యులు ఇప్పటికే మీ ఫోన్‌తో కనెక్ట్ అయ్యారా?", "क्या आपके परिवार वाले पहले से आपके फ़ोन से जुड़े हैं?", "Is your family already connected to your phone?");
    case "sharing":
      return T(
        l,
        "నేను మీ మందుల గురించి, మీ ఆరోగ్యం గురించి మీరు చెప్పినవి మీ కుటుంబంతో పంచుకోవచ్చా? మీ గొంతు రికార్డు చేయను. ఎప్పుడైనా ఆపమని చెప్పవచ్చు. అవునా, కాదా?",
        "क्या मैं आपकी दवाओं और सेहत के बारे में आपकी बताई बातें आपके परिवार को दिखा सकती हूँ? मैं आपकी आवाज़ रिकॉर्ड नहीं करती। आप कभी भी रोक सकती हैं। हाँ या नहीं?",
        "May I share what you tell me about your medicines and how you feel with your family? I don't record your voice, and you can stop any time. Yes or no?",
      );
  }
}

const FINISH = (l: VoiceLanguage, shared: boolean) =>
  T(
    l,
    `సరే, అంతా సిద్ధం. ${shared ? "మీరు చెప్పినవి మీ కుటుంబంతో పంచుకుంటాను." : "ఇప్పుడు ఏదీ పంచుకోవడం లేదు."} ఇప్పుడు మాట్లాడండి: ఈ రోజు ఎలా ఉంది?`,
    `ठीक है, सब तैयार है। ${shared ? "आपकी बताई बातें परिवार को दिखेंगी।" : "अभी कुछ भी साझा नहीं किया जा रहा।"} अब बोलिए: आज कैसा दिन है?`,
    `All set. ${shared ? "What you tell me will be shared with your family." : "Nothing is being shared for now."} Now just talk to me: how is your day going?`,
  );

export type ObContext = { actor: SessionUser; language: VoiceLanguage; transcript: string; state: ObState };

type Step = { text: string; next: ObState | null; apply?: (tx: Tx) => Promise<void>; language?: VoiceLanguage };

/** One answer in, one reply out. `language` on the result is the language the reply (and from now on the conversation) is in. */
export function stepOnboarding({ actor, language, transcript, state }: ObContext): Step {
  const l = language;
  const say = transcript.normalize("NFC");
  const yn = detectConfirmation(say);
  const skip = SKIP.test(say) && !yn;
  const set = (patch: Partial<typeof schema.users.$inferInsert>) => async (tx: Tx) => {
    await tx.update(schema.users).set(patch).where(eq(schema.users.id, actor.userId));
  };
  const go = (step: ObStep, draft?: ObState["draft"]): ObState => ({ step, ...(draft ? { draft } : {}) });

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
      if (yn === "yes") {
        const name = state.draft?.name ?? "";
        return { text: `${T(l, `బాగుంది, ${name}.`, `अच्छा, ${name}।`, `Lovely, ${name}.`)} ${promptFor("age", l)}`, next: go("age"), apply: set({ preferredName: name }) };
      }
      const other = yn === "no" ? null : extractName(say);
      if (other) return { text: promptFor("name_confirm", l, { name: other }), next: go("name_confirm", { name: other }) };
      return { text: T(l, "సరే, మీ పేరు మళ్ళీ చెప్పండి.", "ठीक है, अपना नाम फिर से बताइए।", "All right, please tell me your name again."), next: go("name") };
    }
    case "age": {
      if (skip) return { text: `${T(l, "సరే, చెప్పక్కర్లేదు.", "ठीक है, ज़रूरी नहीं।", "That's fine, no need.")} ${promptFor("address", l)}`, next: go("address") };
      const age = extractAge(say);
      if (!age) return { text: T(l, "వయసు అంకెల్లో చెప్పండి, లేదా “వద్దు” అనండి.", "उम्र अंकों में बताइए, या “छोड़ो” कहिए।", "Please say your age as a number, or say skip."), next: state };
      return { text: `${T(l, "సరే, నోట్ చేసుకున్నాను.", "ठीक है, मैंने लिख लिया।", "Thank you, I've noted it.")} ${promptFor("address", l)}`, next: go("address"), apply: set({ ageYears: age }) };
    }
    case "address": {
      const a = skip ? "respectful" : extractAddress(say);
      if (!a) return { text: T(l, "“అమ్మా”, “నాన్నగారు”, లేదా “పేరుతో గౌరవంగా” అని చెప్పండి.", "“अम्मा”, “नन्ना” या “नाम और जी” में से बताइए।", "Please say “Amma”, “Nanna”, or “by name with respect”."), next: state };
      const said = a === "amma" ? T(l, "అమ్మా", "अम्मा", "Amma") : a === "nanna" ? T(l, "నాన్నగారు", "नन्ना", "Nanna") : T(l, "గౌరవంగా పేరుతో", "नाम और जी के साथ", "by name, with respect");
      return { text: `${T(l, `సరే, మిమ్మల్ని ${said} అని పిలుస్తాను.`, `ठीक है, मैं आपको ${said} कहूँगी।`, `All right, I'll call you ${said}.`)} ${promptFor("meds", l)}`, next: go("meds"), apply: set({ companionAddress: a }) };
    }
    case "meds": {
      if (skip || NONE.test(say) || yn === "no") return { text: `${T(l, "సరే.", "ठीक है।", "All right.")} ${promptFor("family", l)}`, next: go("family") };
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
          `मैंने ${med} को ड्राफ़्ट के रूप में लिखा${when ? `, ${when}` : ""}। जब तक आपका परिवार पर्चे से मिला न ले, मैं याद नहीं दिलाऊँगी। क्या कोई और दवा है?`,
          `I've written ${med} down as a draft${when ? `, ${when}` : ""}. I won't remind you until your family checks it against your prescription. Is there another medicine?`,
        ),
        next: go("meds_more"),
        apply: async (tx) => {
          // Saying the same medicine twice (a retry, a correction) keeps one draft, never two.
          const open = await tx.select({ name: schema.medicationDrafts.heardName }).from(schema.medicationDrafts).where(and(eq(schema.medicationDrafts.elderId, actor.userId), eq(schema.medicationDrafts.status, "draft")));
          if (open.some((d) => d.name.toLowerCase() === med.toLowerCase())) return;
          await tx.insert(schema.medicationDrafts).values({ householdId: actor.householdId, elderId: actor.userId, heardName: med, heardSlots: slots });
        },
      };
    }
    case "meds_more": {
      if (yn === "yes") return { text: T(l, "సరే, తర్వాతి మందు పేరు చెప్పండి.", "ठीक है, अगली दवा का नाम बताइए।", "Go ahead, tell me the next medicine."), next: go("meds") };
      return { text: `${T(l, "సరే.", "ठीक है।", "All right.")} ${promptFor("family", l)}`, next: go("family") };
    }
    case "family": {
      const text =
        yn === "yes"
          ? T(l, "మంచిది. వాళ్ళు మీరు పంచుకున్నవి మాత్రమే చూడగలరు.", "अच्छा। वे सिर्फ़ वही देख सकेंगे जो आप साझा करेंगी।", "Good. They can only see what you choose to share.")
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

export async function loadOnboarding(elderId: string): Promise<{ state: ObState | null; onboarded: boolean; language: VoiceLanguage }> {
  const [u] = await getDb().select({ s: schema.users.voiceOnboarding, at: schema.users.onboardedAt, lang: schema.users.preferredLanguage }).from(schema.users).where(eq(schema.users.id, elderId)).limit(1);
  const lang = (["te-IN", "hi-IN", "en-IN"] as const).find((x) => x === u?.lang) ?? "te-IN";
  const state = u?.s && typeof u.s === "object" && "step" in u.s ? (u.s as ObState) : null;
  return { state, onboarded: Boolean(u?.at), language: lang };
}

/** The turn plan for an answer given during setup. Writes happen in the turn's own transaction, with the new setup state. */
export function planOnboarding(ctx: ObContext): { plan: CarePlan; language: VoiceLanguage } {
  const s = stepOnboarding(ctx);
  const plan: CarePlan = {
    reply: { text: s.text, mode: "ask", emotion: "warm" },
    outcome: { kind: s.next ? "noted" : "recorded", detail: { what: "onboarding", step: ctx.state.step } },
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
  const text = promptFor(state.step, state.step === "language" ? cur.language : cur.language, state.draft);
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
