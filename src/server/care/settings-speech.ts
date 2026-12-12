import { eq } from "drizzle-orm";
import { schema } from "@/server/db";
import type { VoiceLanguage } from "@/server/voice/language";
import type { SpeechPace } from "@/server/voice/persona";
import type { CarePlan } from "./service";

/**
 * Spoken settings: "speak in Hindi", "use a man's voice", "speak slower". These only change how AVoiceAway sounds. They are
 * reversible, touch no care record, and take effect at once with a spoken confirmation in the language that was just chosen.
 * Matched on SHORT utterances so a sentence about something else is never read as a setting.
 */
export type SettingsAsk = { language?: VoiceLanguage; voice?: "female" | "male"; pace?: SpeechPace };

const LANG: [VoiceLanguage, RegExp][] = [
  ["te-IN", /telugu|తెలుగు|तेलुगु|तेलुगू/iu],
  ["hi-IN", /hindi|హిందీ|हिन्दी|हिंदी/iu],
  ["en-IN", /english|ఇంగ్లీష్|ఇంగ్లీషు|ఇంగ్లిష్|अंग्रेज़ी|अंग्रेजी|angrezi/iu],
];
const SPEAK = /\b(speak|talk|reply|answer|respond|switch|change|use|say|matlad\w*|cheppa\w*|cheppu|bol\w*|baat)\b|మాట్లాడ\w*|చెప్ప\w*|మార్చ\w*|టాక్\w*|టాల్క్\w*|స్పీక్\w*|స్విచ్\w*|చేంజ్\w*|ప్లీజ్|बोल\w*|बात|बदल\w*/iu;
const MALE = /\b(male|man'?s|men'?s|man|gents?|boy)\b|మగ\s?(వారి\s?)?గొంత\w*|పురుష\w*|आदमी|पुरुष|मर्द/iu;
const FEMALE = /\b(female|woman'?s|women'?s|woman|lady|ladies|girl)\b|ఆడ\s?(వారి\s?)?గొంత\w*|స్త్రీ\w*|మహిళ\w*|औरत|महिला|लड़की/iu;
const VOICE_WORD = /\b(voice|awaaz|avaz)\b|గొంత\w*|స్వరం|आवाज़?|आवाज/iu;
const SLOW = /\b(slow\w*|nemmadi\w*|dheer\w*|dhire|dhime)\b|నెమ్మది\w*|మెల్లగా|धीरे|धीमे|धीमी/iu;
const FAST = /\b(fast\w*|quick\w*|tez|jaldi|vegam\w*|tondar\w*|jaldhi|speed ga|speedga)\b|వేగంగా|తొందరగా|త్వరగా|ఫాస్ట్\w*|స్పీడ్\s?గా|స్పీడుగా|जल्दी|तेज़|तेज/iu;
const NORMAL = /normal(ly| speed| pace| ga|ga)?\b|usual (speed|pace)|సాధారణ వేగం|సాధారణంగా మాట్లాడ\w*|మామూలు\w*|యథావిధిగా|नॉर्मल|सामान्य (गति|रफ़्तार)|सामान्य तरह|सामान्य गति|आम तरह|पहले जैसे/iu;
// A complaint about slowness ("why are you talking slowly") is a request to speed up, never to slow down.
const WHY_SLOW = /why.*slow|వై.*స్లో\w*|ఎందుకు.*(స్లో\w*|నెమ్మది\w*)|(స్లో\w*|నెమ్మది\w*).*ఎందుకు|इतना धीरे|क्यों.*धीरे/iu;
const SPEED_WORD = /\b(speak|talk|speed|pace|matlad\w*|cheppa\w*|bol\w*)\b|వేగం|మాట్లాడ\w*|చెప్ప\w*|गति|रफ़्तार|बोल\w*|बात/iu;
const FIRST_PERSON_STATEMENT = /^(i|we)\s+(speak|talk|know|like|only|can)\b/iu;

/** Which voice a short answer asks for ("a man's voice", "woman"), or null when it names neither or both. */
export function voiceChoice(text: string): "female" | "male" | null {
  const t = text.normalize("NFC");
  const male = MALE.test(t);
  const female = FEMALE.test(t);
  return male === female ? null : male ? "male" : "female";
}

const MAX_WORDS = 10;

export function settingsAsk(transcript: string): SettingsAsk | null {
  const t = transcript.normalize("NFC").trim();
  const words = t.split(/\s+/).filter(Boolean).length;
  if (!t || words > MAX_WORDS || FIRST_PERSON_STATEMENT.test(t)) return null;
  const ask: SettingsAsk = {};
  const langs = LANG.filter(([, re]) => re.test(t));
  if (langs.length === 1 && SPEAK.test(t) && !VOICE_WORD.test(t)) ask.language = langs[0][0];
  if (VOICE_WORD.test(t) || (SPEAK.test(t) && (MALE.test(t) || FEMALE.test(t)))) {
    const male = MALE.test(t);
    const female = FEMALE.test(t);
    if (male !== female) ask.voice = male ? "male" : "female";
  }
  if (WHY_SLOW.test(t)) ask.pace = "normal";
  else if (NORMAL.test(t) && SPEED_WORD.test(t)) ask.pace = "normal";
  else if (SPEED_WORD.test(t) && SLOW.test(t) && !FAST.test(t)) ask.pace = "slow";
  else if (SPEED_WORD.test(t) && FAST.test(t) && !SLOW.test(t)) ask.pace = "fast";
  return ask.language || ask.voice || ask.pace ? ask : null;
}

const LANG_NAME = { "te-IN": "తెలుగులో", "hi-IN": "हिन्दी में", "en-IN": "English" } as const;

/** The confirmation is spoken in the language that applies AFTER the change, so the person hears it work. */
function confirmation(l: VoiceLanguage, ask: SettingsAsk): string {
  const parts: string[] = [];
  if (l === "te-IN") {
    if (ask.language) parts.push(`ఇకపై ${LANG_NAME[ask.language]} మాట్లాడతాను`);
    if (ask.voice) parts.push(ask.voice === "male" ? "ఇకపై మగ గొంతులో మాట్లాడతాను" : "ఇకపై ఆడ గొంతులో మాట్లాడతాను");
    if (ask.pace) parts.push(ask.pace === "slow" ? "ఇకపై నెమ్మదిగా మాట్లాడతాను" : ask.pace === "fast" ? "ఇకపై కొంచెం వేగంగా మాట్లాడతాను" : "ఇకపై మామూలు వేగంతో మాట్లాడతాను");
    return `సరే, ${parts.join(". ")}.`;
  }
  if (l === "hi-IN") {
    if (ask.language) parts.push(`अब मैं ${LANG_NAME[ask.language]} बात करूँगी`);
    if (ask.voice) parts.push(ask.voice === "male" ? "अब मैं पुरुष की आवाज़ में बोलूँगा" : "अब मैं महिला की आवाज़ में बोलूँगी");
    if (ask.pace) parts.push(ask.pace === "slow" ? "अब मैं धीरे बोलूँगी" : ask.pace === "fast" ? "अब मैं थोड़ा तेज़ बोलूँगी" : "अब मैं सामान्य गति से बोलूँगी");
    return `ठीक है, ${parts.join("। ")}।`;
  }
  if (ask.language) parts.push("I'll speak English from now on");
  if (ask.voice) parts.push(ask.voice === "male" ? "I'll use a man's voice from now on" : "I'll use a woman's voice from now on");
  if (ask.pace) parts.push(ask.pace === "slow" ? "I'll speak more slowly from now on" : ask.pace === "fast" ? "I'll speak a little faster from now on" : "I'll speak at the normal speed from now on");
  return `All right. ${parts.join(". ")}.`;
}

/** `current` is the language the elder was just speaking, used when only the voice or speed changes. */
export function planSettings(ask: SettingsAsk, elderId: string, current: VoiceLanguage): CarePlan {
  return {
    reply: { text: confirmation(ask.language ?? current, ask), mode: "continue", emotion: "warm" },
    outcome: { kind: "changed", detail: { what: "settings", ...ask } },
    apply: async (tx) => {
      const set: Partial<typeof schema.users.$inferInsert> = {};
      if (ask.language) {
        set.preferredLanguage = ask.language;
        set.uiLanguage = ask.language;
      }
      if (ask.voice) set.companionVoice = ask.voice;
      if (ask.pace) set.speechPace = ask.pace;
      if (Object.keys(set).length) await tx.update(schema.users).set(set).where(eq(schema.users.id, elderId));
    },
  };
}
