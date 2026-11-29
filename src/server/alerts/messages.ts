import { slotWord } from "@/server/care/phrases";
import type { Slot } from "@/server/care/time";
import { VOICE_LANGUAGES, type VoiceLanguage } from "@/server/voice/language";

/**
 * Fixed, short sentences for what family is sent and what AVoiceAway says on its own initiative. They are never model
 * output, so they work when the AI is down, and none of them says help is coming, a dose was missed, or anyone is safe.
 * Telugu and Hindi wording still needs review by a native speaker.
 */
const T = (l: VoiceLanguage, te: string, hi: string, en: string) => (l === "te-IN" ? te : l === "hi-IN" ? hi : en);
export const asLanguage = (code: string | null | undefined): VoiceLanguage => VOICE_LANGUAGES.find((l) => l === code) ?? "en-IN";

// ── to family ────────────────────────────────────────────────────────────────────────────────────────────────────
export const family = {
  /** Sent by SMS and spoken on a call. Says nothing about what is wrong: the category stays in the app. */
  alert: (l: VoiceLanguage, elder: string) =>
    T(
      l,
      `ఎ వాయిస్ అవే అలర్ట్: ${elder} గారు అత్యవసర సహాయం అడిగారు. వెంటనే వారికి ఫోన్ చేయండి. ఎ వాయిస్ అవే అత్యవసర సేవలకు కాల్ చేయలేదు, వారు దొరకకపోతే 112కి కాల్ చేయండి. ఎ వాయిస్ అవే యాప్ తెరిచి ధృవీకరించండి.`,
      `ए वॉइस अवे अलर्ट: ${elder} जी ने तुरंत मदद माँगी है। कृपया अभी उन्हें फ़ोन करें। ए वॉइस अवे आपातकालीन सेवाओं को कॉल नहीं करता, वे न मिलें तो 112 पर कॉल करें। ए वॉइस अवे ऐप खोलकर पुष्टि करें।`,
      `AVoiceAway alert: ${elder} asked for urgent help. Please call them now. AVoiceAway has not called emergency services; if you cannot reach them, call 112. Open AVoiceAway to acknowledge.`,
    ),
  /** The words were unclear (for example a garbled Telugu word) but could be an emergency. Says so, and does not claim one. Telugu and Hindi are first drafts for native review. */
  alertUncertain: (l: VoiceLanguage, elder: string) =>
    T(
      l,
      `ఎ వాయిస్ అవే అలర్ట్: ${elder} గారి మాటలు స్పష్టంగా లేవు, కానీ అత్యవసరం కావచ్చు. ఎ వాయిస్ అవేకి ఖచ్చితంగా తెలియదు. వెంటనే వారికి ఫోన్ చేయండి. ఎ వాయిస్ అవే అత్యవసర సేవలకు కాల్ చేయలేదు, వారు దొరకకపోతే 112కి కాల్ చేయండి. ఎ వాయిస్ అవే యాప్ తెరిచి ధృవీకరించండి.`,
      `ए वॉइस अवे अलर्ट: ${elder} जी की बात साफ़ सुनाई नहीं दी, पर यह आपात स्थिति हो सकती है। ए वॉइस अवे को पक्का पता नहीं है। कृपया अभी उन्हें फ़ोन करें। ए वॉइस अवे आपातकालीन सेवाओं को कॉल नहीं करता, वे न मिलें तो 112 पर कॉल करें। ए वॉइस अवे ऐप खोलकर पुष्टि करें।`,
      `AVoiceAway alert: ${elder}'s voice message was unclear and may be an emergency. AVoiceAway is not sure. Please call them now. AVoiceAway has not called emergency services; if you cannot reach them, call 112. Open AVoiceAway to acknowledge.`,
    ),
  noResponse: (l: VoiceLanguage, elder: string, what: "medicine" | "checkin", slot?: Slot) =>
    what === "medicine"
      ? T(
          l,
          `ఎ వాయిస్ అవే: ${elder} గారు ${slot ? slotWord(l, slot) + " " : ""}మందుల రిమైండర్‌కి స్పందించలేదు. మందు మానేశారని కాదు, రాసి లేదు అంతే. వీలైతే ఫోన్ చేసి చూడండి.`,
          `ए वॉइस अवे: ${elder} जी ने ${slot ? slotWord(l, slot) + " " : ""}दवा की याद दिलाने का जवाब नहीं दिया। इसका मतलब यह नहीं कि दवा छूटी, बस कुछ लिखा नहीं है। हो सके तो फ़ोन करके देखिए।`,
          `AVoiceAway: ${elder} has not responded to the ${slot ? slot + " " : ""}medicine reminder. This does not mean a dose was missed; nothing has been noted. You may want to call them.`,
        )
      : T(
          l,
          `ఎ వాయిస్ అవే: ${elder} గారు ఈ రోజు పలకరింపుకు స్పందించలేదు. వీలైతే ఫోన్ చేసి చూడండి.`,
          `ए वॉइस अवे: ${elder} जी ने आज के हालचाल वाले संदेश का जवाब नहीं दिया। हो सके तो फ़ोन करके देखिए।`,
          `AVoiceAway: ${elder} has not replied to today's check-in. You may want to call them.`,
        ),
};

// ── from AVoiceAway to the elder ─────────────────────────────────────────────────────────────────────────────────────
const join = (l: VoiceLanguage, names: string[]) => names.join(T(l, " మరియు ", " और ", " and "));
const greeting = (l: VoiceLanguage, hour: number) =>
  hour < 12 ? T(l, "శుభోదయం", "सुप्रभात", "Good morning") : hour < 17 ? T(l, "నమస్కారం", "नमस्ते", "Good afternoon") : T(l, "శుభ సాయంత్రం", "शुभ संध्या", "Good evening");

export const prompts = {
  /** `addr` is the elder's chosen form of address, "" for the respectful default. The wording names what the FAMILY scheduled; it gives no dose. */
  medicineReminder: (l: VoiceLanguage, names: string[], addr = "") =>
    T(
      l,
      `${addr ? addr + ", " : ""}${join(l, names)} వేసుకునే సమయం అయింది అండి. వేసుకున్నాక నాకు చెప్పండి.`,
      `${join(l, names)} का समय हो गया है जी। ले लें तो मुझे बता दीजिए।`,
      `It's time for your ${join(l, names)}, as your family scheduled. Tell me once you've taken it.`,
    ),
  wellnessCheckin: (l: VoiceLanguage, hour: number, addr = "") =>
    T(
      l,
      `${greeting(l, hour)}${addr ? " " + addr : ""}! ఎలా ఉన్నారు అండి? ఈ రోజు ఎలా అనిపిస్తోంది?`,
      `${greeting(l, hour)} जी! आप कैसे हैं? आज कैसा लग रहा है?`,
      `${greeting(l, hour)}! How are you feeling today?`,
    ),
};

// ── what the elder sees about their own alert, in plain words, in every state ───────────────────────────────────
export type ElderAlertView = { state: "open" | "acknowledged" | "escalated" | "closed"; reached: "none" | "app_or_phone_sent" | "delivered"; acknowledged: boolean; noFamilyAlerted: boolean };
export const elderAlertLine = (l: VoiceLanguage, v: ElderAlertView): string => {
  if (v.noFamilyAlerted)
    return T(l, "మీ కుటుంబానికి అలర్ట్ పంపలేకపోయాను. దయచేసి 112కి మీరే ఫోన్ చేయండి.", "परिवार को अलर्ट नहीं भेज पाया। कृपया 112 पर आप खुद फ़ोन करें।", "I could not send an alert to your family. Please call 112 yourself.");
  if (v.acknowledged)
    return T(l, "మీ కుటుంబంలో ఒకరు అలర్ట్ చూశారు. సహాయం వస్తోందని దీని అర్థం కాదు. అవసరమైతే 112కి ఫోన్ చేయండి.", "परिवार के किसी सदस्य ने अलर्ट देख लिया है। इसका मतलब यह नहीं कि मदद आ रही है। ज़रूरत हो तो 112 पर फ़ोन करें।", "A family member has seen the alert. That does not mean help is on the way. Call 112 if you need it.");
  if (v.state === "escalated")
    return T(l, "ఇంకా ఎవరూ చూడలేదు. మరింత మందికి ప్రయత్నిస్తున్నాను. దయచేసి 112కి ఫోన్ చేయండి.", "अभी किसी ने नहीं देखा है। और लोगों तक पहुँचने की कोशिश कर रहा हूँ। कृपया 112 पर फ़ोन करें।", "Nobody has seen it yet. I'm trying more people. Please call 112.");
  return v.reached === "delivered"
    ? T(l, "అలర్ట్ మీ కుటుంబం ఫోన్‌కి చేరింది, కానీ ఇంకా ఎవరూ చూడలేదు. 112కి ఫోన్ చేయండి.", "अलर्ट परिवार के फ़ोन तक पहुँचा है, पर अभी किसी ने नहीं देखा। 112 पर फ़ोन करें।", "The alert reached your family's phone, but nobody has seen it yet. Call 112.")
    : T(l, "మీ కుటుంబానికి అలర్ట్ పంపే ప్రయత్నంలో ఉన్నాను. ఇంకా చేరిందో లేదో తెలియదు. 112కి ఫోన్ చేయండి.", "परिवार को अलर्ट भेजने की कोशिश चल रही है। पहुँचा या नहीं, अभी पता नहीं। 112 पर फ़ोन करें।", "I'm trying to send the alert to your family. I don't know yet whether it arrived. Call 112.");
};
