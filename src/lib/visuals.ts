import type { Scene } from "@/lib/scene";

/**
 * The one or two small illustrations shown on the elder's screen. They follow what was REALLY said or done this turn (a word the
 * elder spoke, the conversation scene), never a timer, and never invent a relationship: "daughter" only appears after the elder
 * said daughter. They are generic illustrations, not photographs of anyone. Only the ids leave the server, never the words.
 */
export const VISUALS = ["family", "woman", "man", "girl", "boy", "child", "plant", "music", "medicine", "food", "tea", "home", "calendar", "privacy", "phone", "heart"] as const;
export type VisualId = (typeof VISUALS)[number];
export const isVisual = (v: unknown): v is VisualId => typeof v === "string" && (VISUALS as readonly string[]).includes(v);

/** Spoken-word cues in English, Telugu and Hindi (and the Latin spellings people use for them). Order = priority. */
const CUES: [VisualId, RegExp][] = [
  ["girl", /granddaughter|మనవరాలు|पोती|नातिन|manavaralu/i],
  ["boy", /grandson|మనవడు|पोता|नाती|manavadu/i],
  ["child", /grandchild|grandkids|మనవలు|మనవళ్ళు|पोते-पोतियाँ|पोते पोती/i],
  ["woman", /\bdaughter|కూతురు|కుమార్తె|बेटी|\bbeti\b|koothuru|kuturu/i],
  ["man", /\bson\b|కొడుకు|కుమారుడు|बेटा|\bbeta\b|koduku/i],
  ["family", /children|kids|\bfamily\b|కుటుంబం|పిల్లలు|परिवार|बच्चे|बच्चों|pillalu|bachche/i],
  ["plant", /garden|gardening|plants?\b|flowers?\b|తోట|మొక్క|పూలు|बाग|बगीचा|पौधे|फूल/i],
  ["music", /\bsongs?\b|music|singing|సంగీతం|పాటలు|పాట\b|गाने|गाना|संगीत|गीत/i],
  ["medicine", /tablet|medicine|medication|\bpills?\b|\bbp\b|మందు|మాత్ర|టాబ్లెట్|दवा|दवाई|गोली|टैबलेट/i],
  ["tea", /\btea\b|coffee|chai|టీ\b|కాఫీ|చాయ్|चाय|कॉफ़ी|कॉफी/i],
  ["food", /breakfast|lunch|dinner|tiffin|cooking|\bcook|\bate\b|\beat|\bfood|టిఫిన్|భోజనం|వంట|అన్నం|नाश्ता|खाना|खाने|रोटी/i],
  ["home", /\bhome\b|\bhouse\b|ఇల్లు|ఇంట్లో|घर/i],
  ["calendar", /\bplans?\b|schedule|appointment|calendar|tomorrow|ప్రణాళిక|రేపు|कल का|अपॉइंटमेंट|कैलेंडर/i],
];

/** What the screen shows for a scene when nothing more specific was said. Calm scenes show nothing: no decoration for its own sake. */
const SCENE_DEFAULT: Partial<Record<Scene, VisualId[]>> = {
  medicines: ["medicine"],
  family: ["family"],
  privacy: ["privacy"],
  day: ["calendar"],
  help: ["phone"],
  connected: ["heart"],
};
export const defaultVisuals = (scene: Scene): VisualId[] => SCENE_DEFAULT[scene] ?? [];

/**
 * At most two illustrations for this turn: the first two distinct cues in the elder's words (granddaughter before daughter before
 * family ...), else the scene's own picture. An emergency shows only the phone.
 */
export function visualsForTurn(i: { transcript: string; scene: Scene; emergency?: boolean }): VisualId[] {
  if (i.emergency || i.scene === "help") return ["phone"];
  const hits: VisualId[] = [];
  for (const [id, re] of CUES) if (re.test(i.transcript) && !hits.includes(id)) hits.push(id);
  const picked = hits.slice(0, 2);
  return picked.length ? picked : defaultVisuals(i.scene);
}

/** One plain word for each, in the elder's language, shown under the picture so it reads as a label, not a portrait. */
export const VISUAL_LABEL: Record<VisualId, [te: string, hi: string, en: string]> = {
  family: ["కుటుంబం", "परिवार", "Family"],
  woman: ["కూతురు", "बेटी", "Daughter"],
  man: ["కొడుకు", "बेटा", "Son"],
  girl: ["మనవరాలు", "पोती", "Granddaughter"],
  boy: ["మనవడు", "पोता", "Grandson"],
  child: ["మనవలు", "पोते-पोतियाँ", "Grandchildren"],
  plant: ["తోట", "बाग़", "Garden"],
  music: ["పాటలు", "गाने", "Music"],
  medicine: ["మందులు", "दवा", "Medicine"],
  food: ["భోజనం", "खाना", "Food"],
  tea: ["టీ", "चाय", "Tea"],
  home: ["ఇల్లు", "घर", "Home"],
  calendar: ["ఈ రోజు", "आज", "My day"],
  privacy: ["గోప్యత", "निजता", "Privacy"],
  phone: ["ఫోన్", "फ़ोन", "Phone"],
  heart: ["కలిసి", "साथ", "Together"],
};
