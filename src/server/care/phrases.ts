import type { VoiceLanguage } from "@/server/voice/language";
import type { Slot } from "./time";

/**
 * Fixed, short, spoken-style sentences for care actions, in Telugu, Hindi and English. They are NOT model output:
 * what AVoiceAway says about a record must come from the record. Every sentence says "you told me" (self-reported), never
 * that something was verified, and "no note" never means "missed". Telugu and Hindi wording needs native-speaker review.
 */
type Day = "today" | "yesterday";
type Status = "taken" | "not_taken";

const SLOT: Record<VoiceLanguage, Record<Slot, string>> = {
  "te-IN": { morning: "ఉదయం", afternoon: "మధ్యాహ్నం", evening: "సాయంత్రం", night: "రాత్రి" },
  "hi-IN": { morning: "सुबह", afternoon: "दोपहर", evening: "शाम", night: "रात" },
  "en-IN": { morning: "morning", afternoon: "afternoon", evening: "evening", night: "night" },
};
export const slotWord = (l: VoiceLanguage, s: Slot) => SLOT[l][s];

export function when(l: VoiceLanguage, day: Day, slot: Slot): string {
  if (l === "te-IN") return `${day === "today" ? "ఈ" : "నిన్న"} ${SLOT[l][slot]}`;
  if (l === "hi-IN") return `${day === "today" ? "आज" : "कल"} ${SLOT[l][slot]}`;
  if (day === "today") return slot === "night" ? "tonight" : `this ${slot}`;
  return slot === "night" ? "last night" : `yesterday ${slot}`;
}

const T = (l: VoiceLanguage, te: string, hi: string, en: string) => (l === "te-IN" ? te : l === "hi-IN" ? hi : en);

export const phrases = {
  confirm: (l: VoiceLanguage, name: string, status: Status, w: string) =>
    status === "taken"
      ? T(l, `${w} ${name} వేసుకున్నారని రాసుకోమంటారా?`, `${w} की ${name} ले ली, ऐसा लिख लूँ?`, `Shall I note that you took your ${name} ${w}?`)
      : T(l, `${w} ${name} వేసుకోలేదని రాసుకోమంటారా?`, `${w} की ${name} नहीं ली, ऐसा लिख लूँ?`, `Shall I note that you did not take your ${name} ${w}?`),
  confirmChange: (l: VoiceLanguage, name: string, was: Status, w: string) =>
    was === "taken"
      ? T(l, `${w} ${name} వేసుకున్నారని ముందు రాశాను. ఇప్పుడు వేసుకోలేదని మార్చమంటారా?`, `${w} की ${name} पहले "ली" लिखी थी। अब "नहीं ली" कर दूँ?`, `I had noted that you took your ${name} ${w}. Shall I change it to not taken?`)
      : T(l, `${w} ${name} వేసుకోలేదని ముందు రాశాను. ఇప్పుడు వేసుకున్నారని మార్చమంటారా?`, `${w} की ${name} पहले "नहीं ली" लिखी थी। अब "ली" कर दूँ?`, `I had noted that you did not take your ${name} ${w}. Shall I change it to taken?`),
  // Said only after the record has really been saved. `addr` is the elder's chosen form of address ("" for the respectful default).
  recorded: (l: VoiceLanguage, addr = "") => T(l, `సరేనండి${addr ? " " + addr : ""}, గుర్తు పెట్టుకున్నాను.`, "ठीक है जी, लिख लिया।", "Done, I've noted it."),
  changed: (l: VoiceLanguage, addr = "") => T(l, `సరేనండి${addr ? " " + addr : ""}, మార్చాను.`, "ठीक है जी, बदल दिया।", "Done, I've changed it."),
  declined: (l: VoiceLanguage) => T(l, "సరే, రాయలేదు. సరిగ్గా ఏమైందో చెప్పండి.", "ठीक है, नहीं लिखा। सही क्या है, बताइए।", "Okay, I haven't noted it. Tell me what's right."),
  already: (l: VoiceLanguage, status: Status) =>
    status === "taken"
      ? T(l, "అది ఇప్పటికే వేసుకున్నారని రాసి ఉంది.", "यह पहले ही \"ली\" लिखा हुआ है।", "That's already noted as taken.")
      : T(l, "అది ఇప్పటికే వేసుకోలేదని రాసి ఉంది.", "यह पहले ही \"नहीं ली\" लिखा हुआ है।", "That's already noted as not taken."),
  askWhich: (l: VoiceLanguage, names: string[]) => T(l, `ఏ టాబ్లెట్? ${names.join(" లేదా ")}?`, `कौन सी? ${names.join(" या ")}?`, `Which one: ${names.join(" or ")}?`),
  // The elder said they took "a tablet" without saying which: one warm question, naming their own medicines.
  askWhichTaken: (l: VoiceLanguage, names: string[], addr = "") =>
    T(l, `సరేనండి${addr ? " " + addr : ""}! ఏ మాత్ర వేసుకున్నారు అండి? ${names.join(" లేదా ")}?`, `ठीक है जी! कौन सी दवा ली आपने? ${names.join(" या ")}?`, `Okay! Which one did you take: ${names.join(" or ")}?`),
  askSlot: (l: VoiceLanguage, name: string, slots: Slot[]) =>
    T(l, `${name} ఏ సమయానికి? ${slots.map((s) => SLOT[l][s]).join(" లేదా ")}?`, `${name} किस समय की? ${slots.map((s) => SLOT[l][s]).join(" या ")}?`, `Which time for your ${name}: ${slots.map((s) => SLOT[l][s]).join(" or ")}?`),
  /** "I'm taking it now" when the family's list says another time of day. Only restates the family's list; it never tells anyone to skip or take a dose. */
  wrongTime: (l: VoiceLanguage, name: string, slots: Slot[], now: Slot, others: string[]) => {
    const list = slots.map((s) => SLOT[l][s]).join(", ");
    return T(
      l,
      `${name} ${list} కోసం అని మీ కుటుంబం రాశారు. ఇప్పుడు ${SLOT[l][now]} సమయం${others.length ? `, ${others.join(", ")} వేసుకునే సమయం` : ""}. సందేహంగా ఉంటే మీ కుటుంబాన్ని లేదా డాక్టర్‌ని అడగండి.`,
      `आपके परिवार ने लिखा है कि ${name} ${list} के लिए है। अभी ${SLOT[l][now]} का समय है${others.length ? `, ${others.join(", ")} लेने का समय है` : ""}। शक हो तो परिवार या डॉक्टर से पूछ लीजिए।`,
      `Your family wrote that ${name} is for the ${list}. It's ${SLOT[l][now]} now${others.length ? `, time for your ${others.join(", ")}` : ""}. If you're unsure, please ask your family or your doctor.`,
    );
  },
  clarifyStatus: (l: VoiceLanguage) => T(l, "వేసుకున్నారా, వేసుకోలేదా? ఒకసారి స్పష్టంగా చెప్పండి.", "ली या नहीं ली? एक बार साफ़ बताइए।", "Did you take it or not? Please tell me clearly."),
  tooOld: (l: VoiceLanguage) => T(l, "ఈ రోజు లేదా నిన్నటి గురించి మాత్రమే రాయగలను.", "सिर्फ़ आज या कल की बात ही लिखी जा सकती है जी।", "I can only note today or yesterday."),
  noMedicines: (l: VoiceLanguage) => T(l, "మీ మందుల జాబితాలో ఇంకా ఏమీ లేదు. కుటుంబ సభ్యులు చేర్చాలి.", "आपकी दवाओं की सूची में अभी कुछ नहीं है। परिवार का कोई सदस्य जोड़ सकता है।", "I don't have any medicines on your list yet. A family member can add them."),
  couldNotNote: (l: VoiceLanguage) =>
    T(l, "మీరు చెప్పింది ఇప్పుడు రాసుకోలేకపోయాను. కాసేపటి తర్వాత మళ్ళీ చెప్పండి.", "आपने जो बताया, वह मैं अभी लिख नहीं पाई। थोड़ी देर बाद फिर बताइए।", "I couldn't note that down just now. Please tell me again in a little while."),
  alsoNoted: (l: VoiceLanguage) => T(l, "మిగతా విషయం కూడా రాసుకున్నాను.", "बाकी बात भी मैंने लिख ली है।", "I have also noted the rest of what you said."),
  // Two medicines in one sentence: the first is confirmed now, the rest are asked next (one pending record at a time).
  thenAbout: (l: VoiceLanguage, names: string[]) => T(l, `తర్వాత ${names.join(", ")} గురించి చెప్పండి.`, `फिर ${names.join(", ")} के बारे में बताइए।`, `Then tell me about ${names.join(" and ")}.`),
  noted: (l: VoiceLanguage) => T(l, "ఇది నోట్ చేసుకున్నాను.", "यह मैंने लिख लिया है।", "I've noted that."),
  heardTaken: (l: VoiceLanguage, name: string, w: string, at: string) =>
    T(l, `${w} ${name} వేసుకున్నారని ${at}కి చెప్పారు.`, `आपने बताया था कि ${w} की ${name} ${at} बजे ली थी।`, `You told me you took your ${name} ${w}, at ${at}.`),
  heardNotTaken: (l: VoiceLanguage, name: string, w: string) =>
    T(l, `${w} ${name} వేసుకోలేదని చెప్పారు.`, `आपने बताया था कि ${w} की ${name} नहीं ली।`, `You told me you did not take your ${name} ${w}.`),
  heardNothing: (l: VoiceLanguage, name: string, w: string) =>
    T(l, `${w} ${name} గురించి మీరు నాకు ఏమీ చెప్పలేదు.`, `${w} की ${name} के बारे में आपने मुझे कुछ नहीं बताया।`, `You haven't told me anything about your ${name} ${w}.`),
  noNoteMeansNothing: (l: VoiceLanguage) =>
    T(
      l,
      "నా దగ్గర రాసి లేదు అండి, అంతే. వేసుకోలేదని కాదు. కాస్త గుర్తు చేసుకోండి, టాబ్లెట్ల డబ్బా దగ్గర ఉందా? ఖచ్చితంగా తెలియకపోతే కుటుంబ సభ్యులనో డాక్టర్‌నో అడగండి అండి.",
      "मेरे पास लिखा नहीं है जी, बस इतना। इसका मतलब यह नहीं कि नहीं ली। ज़रा याद कीजिए, दवा का डिब्बा पास में है क्या? पक्का न पता हो तो परिवार या डॉक्टर से पूछ लीजिए जी।",
      "I just don't have a note. That doesn't mean you didn't take it. Try to recall, is your medicine box nearby? If you're not sure, please ask a family member or your doctor.",
    ),
  nothingYet: (l: VoiceLanguage) => T(l, "ఇంకా ఏ టాబ్లెట్ సమయం రాలేదు.", "अभी किसी दवा का समय नहीं हुआ है।", "No medicine time has come yet."),
};
