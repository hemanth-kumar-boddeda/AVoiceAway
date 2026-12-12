import type { VoiceLanguage } from "./language";

/**
 * Spoken control of the conversation itself: "that's all, goodbye" ends the hands-free session, "say that again" repeats the last
 * reply, "wait" stops it talking but keeps listening. Matched deterministically on SHORT utterances only, so a sentence like "should I stop taking my tablet" is never mistaken for
 * "stop". Neither control writes any care record, and an emergency phrase is always checked before this runs.
 */
export type SessionControl = "end" | "pause" | "repeat";

const norm = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFC")
    .replace(/[.,!?;:"'`’“”()\-–—।]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Polite words that may surround a control phrase without changing its meaning.
const FILLER = /\b(ok|okay|thanks|thank you|please|now|sare|sari|theek hai|thik hai|ji|amma|nanna|dhanyavadalu|shukriya|dhanyavad)\b|సరే|ధన్యవాదాలు|ఇక|धन्यवाद|ठीक है|जी|अब/g;

const END = [
  "bye", "bye bye", "goodbye", "good bye", "stop listening", "that s all", "thats all", "that is all", "that s enough", "thats enough", "that is enough",
  "i am done", "i m done", "end", "end conversation", "end the conversation", "see you later", "talk later", "talk to you later", "go to sleep", "no more",
  "i m done talking", "i am done talking", "that s it", "that s it for today", "inka matladanu", "ika matladanu", "ippatiki chaalu", "ippatiki chalu",
  "alvida", "bas", "bas karo", "bas itna hi", "bas itna", "band karo", "baad mein baat karenge", "phir baat karenge", "phir milte hain",
  "chalu ika", "chaalu ika", "ika chaalu", "aapesi", "malli matladatanu", "tarvata matladatanu", "tarvata matladadam", "velthanu", "velli vastanu",
  "अलविदा", "बस", "बस करो", "बस इतना ही", "बंद करो", "बाद में बात करेंगे", "फिर बात करेंगे", "फिर मिलते हैं", "बाय", "बाय बाय",
  "ఇక చాలు", "చాలు ఇక", "ఆపేయండి", "తర్వాత మాట్లాడతాను", "తర్వాత మాట్లాడదాం", "వెళ్తాను", "వెళ్ళొస్తాను", "బై", "బై బై",
];

const PAUSE = [
  "stop", "wait", "wait a minute", "one minute", "one second", "hold on", "just a minute",
  "ruko", "rukiye", "ek minute", "chup", "aagu", "aagandi", "okka nimisham", "undu", "undandi", "chaalu", "chalu", "aapu", "aapandi",
  "रुको", "रुकिए", "रुक जाओ", "एक मिनट", "ज़रा रुको",
  "ఆగు", "ఆగండి", "ఒక్క నిమిషం", "ఒక్క నిమిషం ఆగు", "ఒక్క నిమిషం ఆగండి", "ఉండు", "ఉండండి", "చాలు", "ఆపు", "ఆపండి",
];

const REPEAT = [
  "repeat", "repeat that", "say that again", "say it again", "once more", "again", "pardon", "sorry what", "what did you say", "can you repeat", "please repeat", "repeat it", "come again",
  "phir se bolo", "phir se boliye", "dobara bolo", "dobara boliye", "ek baar aur", "phir se", "kya kaha", "kya bola", "dohrao", "dobara",
  "malli cheppandi", "malli cheppu", "inkosari cheppandi", "inkosari", "malli", "emannaru", "emanna",
  "फिर से बोलो", "फिर से बोलिए", "दोबारा बोलो", "दोबारा बोलिए", "एक बार और", "फिर से", "क्या कहा", "दोहराओ", "दोबारा",
  "మళ్ళీ చెప్పండి", "మళ్ళీ చెప్పు", "ఇంకోసారి చెప్పండి", "ఇంకోసారి", "మళ్ళీ", "ఏమన్నారు", "ఏమన్నావు",
];

const MAX_WORDS = 6;
const strip = (t: string) => norm(t).replace(FILLER, " ").replace(/\s+/g, " ").trim();
const ENDS = new Set(END.map(norm));
const REPEATS = new Set(REPEAT.map(norm));
const PAUSES = new Set(PAUSE.map(norm));

export function detectSessionControl(transcript: string): SessionControl | null {
  const whole = norm(transcript);
  if (!whole || whole.split(" ").length > MAX_WORDS + 3) return null;
  const core = strip(transcript);
  if (ENDS.has(whole)) return "end"; // before fillers are removed: "ఇక చాలు" ends, "చాలు" only pauses
  if (PAUSES.has(whole) || PAUSES.has(core)) return "pause";
  if (!core || core.split(" ").length > MAX_WORDS) return null;
  if (ENDS.has(core)) return "end";
  if (REPEATS.has(core) || REPEATS.has(whole)) return "repeat";
  return null;
}

/** Fixed goodbye, not model output. It says only that listening stops, never that anything was recorded or that anyone was informed. */
export const GOODBYE: Record<VoiceLanguage, string> = {
  "te-IN": "సరే, ఇక ఆపుతున్నాను. మళ్ళీ మాట్లాడాలంటే మాట్లాడండి బటన్ నొక్కండి.",
  "hi-IN": "ठीक है, अब मैं सुनना बंद कर रही हूँ। फिर बात करनी हो तो बोलिए बटन दबाइए।",
  "en-IN": "All right, I'll stop listening now. Tap Talk whenever you want to chat again.",
};

/** Said instead of repeating when there is nothing yet to repeat. */
export const NOTHING_TO_REPEAT: Record<VoiceLanguage, string> = {
  "te-IN": "ఇంకా చెప్పడానికి ఏమీ లేదు. చెప్పండి, వింటున్నాను.",
  "hi-IN": "अभी दोहराने के लिए कुछ नहीं है। बोलिए, मैं सुन रही हूँ।",
  "en-IN": "There is nothing to repeat yet. Go ahead, I'm listening.",
};
