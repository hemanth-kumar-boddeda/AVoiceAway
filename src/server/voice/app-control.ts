import type { VoiceLanguage } from "./language";

/**
 * Spoken control of the app itself: "open My Day", "go back", "dark mode", "what can you do". Deterministic and bounded: a SHORT
 * utterance is matched against a closed list, the answer is fixed text (never model output), and the only effect is a screen change
 * the browser performs. Nothing is written to a care record. Longer sentences are ordinary conversation, so "I went to the day
 * programme" is never read as a command.
 */
export type AppControl =
  | { kind: "navigate"; to: "talk" | "day" | "more" | "home" | "back" }
  | { kind: "theme"; mode: "system" | "light" | "dark" }
  | { kind: "help" };

const MAX_WORDS = 7;
const norm = (t: string) => t.toLowerCase().normalize("NFC").replace(/[.,!?;:"'`’“”()\-–—।]/g, " ").replace(/\s+/g, " ").trim();
const POLITE = /\b(can you|could you|will you|make it|ippudu|ippude|abhi|ki vellu|ki velli|ki vellandi|ki teesukelli|ki po|ko jao|par chalo|pe chalo|please|ok|okay|now|ji|kindly|chupinchu|chupinchandi|kholo|kholiye|karo|kijiye|cheyyi|cheyyandi|open|show|go to|take me to|take me|switch to|turn on|put on)\b|దయచేసి|చూపించు|చూపించండి|తెరవండి|తెరువు|చేయండి|చేయి|खोलो|खोलिए|दिखाओ|दिखाइए|कीजिए|करो|जाओ|जाइए/giu;

const DAY = /\b(my day|today'?s plan|today plan|aaj ka din|mera din|nenu ee roju|naa roju)\b|నా రోజు|ఈ రోజు ప్లాన్|మై డే|मेरा दिन|आज का दिन|माय डे/iu;
const MORE = /\b(more|menu|settings|options)\b|మరిన్ని|మెనూ|సెట్టింగ్స్|సెట్టింగులు|మోర్|और|मेन्यू|सेटिंग्स?/iu;
const TALK = /\b(talk|talk screen|chat|voice screen)\b|మాట్లాడు స్క్రీన్|టాక్|బोलिए स्क्रीन|टॉक/iu;
const HOME = /\b(home|main screen|first screen)\b|హోమ్|ముఖ్య స్క్రీన్|होम|मुख्य स्क्रीन/iu;
const BACK = /\b(go back|back|previous|peeche|piche|venakki)\b|వెనక్కి|వెనుకకు|వెనక్కు|पीछे|वापस/iu;
const DARK = /\b(dark|night)\b|డార్క్|చీకటి|రాత్రి మోడ్|डार्क|अंधेरा|नाइट/iu;
const LIGHT = /\b(light|bright|day mode|daylight)\b|లైట్|వెలుగు|పగటి|लाइट|उजाला|रोशनी/iu;
const SYSTEM = /\b(system|automatic|auto|device)\b|సిస్టమ్|ఆటో|ఆటోమేటిక్|सिस्टम|ऑटो|ऑटोमैटिक/iu;
const THEME_WORD = /\b(theme|mode|colou?rs?|screen)\b|థీమ్|మోడ్|రంగు\w*|స్క్రీన్|थीम|मोड|रंग|स्क्रीन/iu;
const HELP = /\b(what can you do|what do you do|help me use|how do i use|how to use|what can i say|what can i ask)\b|నువ్వు ఏం చేయగలవు|మీరు ఏం చేయగలరు|ఏం చేయగలవు|ఏం చేయగలరు|మీరు ఏమి చేయగలరు|आप क्या कर सकते हैं|तुम क्या कर सकती हो|क्या कर सकती हो|क्या कर सकते हो/iu;

export function detectAppControl(transcript: string): AppControl | null {
  const t = norm(transcript);
  if (!t || t.split(" ").length > MAX_WORDS + 3) return null;
  if (HELP.test(t)) return { kind: "help" };
  const core = t.replace(POLITE, " ").replace(/\s+/g, " ").trim();
  if (!core || core.split(" ").length > MAX_WORDS) return null;
  // A theme needs a theme word ("dark mode", "డార్క్ మోడ్") or to be just the colour; "it is dark outside" has too many words and no theme word.
  if (core.split(" ").length <= 4 && (THEME_WORD.test(t) || core.split(" ").length === 1)) {
    if (SYSTEM.test(core) && THEME_WORD.test(t)) return { kind: "theme", mode: "system" };
    if (DARK.test(core)) return { kind: "theme", mode: "dark" };
    if (LIGHT.test(core)) return { kind: "theme", mode: "light" };
  }
  // A screen name inside a longer sentence ("I want more tea") is conversation: it needs a command word, or to be one or two words on its own.
  if (core.split(" ").length > 4 || (core.split(" ").length > 2 && core === t)) return null;
  if (BACK.test(core)) return { kind: "navigate", to: "back" };
  if (DAY.test(core)) return { kind: "navigate", to: "day" };
  if (MORE.test(core)) return { kind: "navigate", to: "more" };
  if (HOME.test(core)) return { kind: "navigate", to: "home" };
  if (TALK.test(core)) return { kind: "navigate", to: "talk" };
  return null;
}

const T = (l: VoiceLanguage, te: string, hi: string, en: string) => (l === "te-IN" ? te : l === "hi-IN" ? hi : en);

/** Fixed spoken confirmation. It says what the screen is doing, never that anything was saved or sent. */
export function appControlReply(c: AppControl, l: VoiceLanguage): string {
  if (c.kind === "help")
    return T(
      l,
      "నాతో కబుర్లు చెప్పొచ్చు. మందులు వేసుకున్నారో లేదో, ఎలా ఉందో చెప్పొచ్చు. నా రోజు చూపించమనొచ్చు, భాష, గొంతు, వేగం మార్చమనొచ్చు, డార్క్ లేదా లైట్ మోడ్ అనొచ్చు. అత్యవసరమైతే ఎర్ర 112 బటన్ నొక్కండి.",
      "आप मुझसे बात कर सकते हैं, दवा या तबीयत के बारे में बता सकते हैं, मेरा दिन खुलवा सकते हैं, भाषा, आवाज़ या गति बदलवा सकते हैं, और डार्क या लाइट मोड कह सकते हैं। ज़रूरत हो तो लाल 112 बटन दबाइए।",
      "You can chat with me, tell me about your medicines or how you feel, ask for My Day, change language, voice or speed, or say dark or light mode. In an emergency, press the red Call 112 button.",
    );
  if (c.kind === "theme")
    return c.mode === "dark"
      ? T(l, "సరే, డార్క్ మోడ్.", "ठीक है, डार्क मोड।", "Done, dark mode.")
      : c.mode === "light"
        ? T(l, "సరే, లైట్ మోడ్.", "ठीक है, लाइट मोड।", "Done, light mode.")
        : T(l, "సరే, ఫోన్ సెట్టింగ్ ప్రకారం ఉంటుంది.", "ठीक है, अब फ़ोन की सेटिंग के अनुसार रहेगा।", "Done, it will follow your phone's setting.");
  return {
    talk: T(l, "సరే, మాట్లాడే స్క్రీన్‌కి వెళ్తున్నాను.", "ठीक है, बात करने वाली स्क्रीन पर चल रही हूँ।", "Going to the Talk screen."),
    day: T(l, "సరే, మీ రోజు చూపిస్తున్నాను.", "ठीक है, आपका दिन दिखा रही हूँ।", "Opening My Day."),
    more: T(l, "సరే, మరిన్ని ఆప్షన్లు తెరుస్తున్నాను.", "ठीक है, और विकल्प खोल रही हूँ।", "Opening More."),
    home: T(l, "సరే, ముఖ్య స్క్రీన్‌కి వెళ్తున్నాను.", "ठीक है, मुख्य स्क्रीन पर चल रही हूँ।", "Going to the home screen."),
    back: T(l, "సరే, వెనక్కి వెళ్తున్నాను.", "ठीक है, पीछे जा रही हूँ।", "Going back."),
  }[c.to];
}
