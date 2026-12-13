import { eq } from "drizzle-orm";
import type { SessionUser, Tx } from "@/server/auth/sessions";
import { detectConfirmation } from "@/server/care/confirmation";
import { expireOpenPending } from "@/server/care/service";
import { getDb, schema } from "@/server/db";
import { appendCareEvent } from "@/server/events";
import { languageFromScript, type VoiceLanguage } from "./language";
import { inVoice } from "./voice-grammar";

/**
 * There is no spoken questionnaire. The first Talk speaks one short greeting; from then on it is ordinary conversation.
 * Name, age and form of address are optional: the conversation model may PROPOSE them, and the checks below decide what is
 * kept. A declined question is remembered (users.voiceOnboarding = { declined }) so it is not asked again.
 */
export const PROFILE_FIELDS = ["name", "age"] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];

const GREETING: Record<VoiceLanguage, string> = {
  "te-IN": "నమస్కారం అండి! నేను ఎ వాయిస్ అవే, ఒక AI ని. మన మాటలు రాతగా సేవ్ అవుతాయి. మీ పేరు ఏమిటి అండి?",
  "hi-IN": "नमस्ते जी! मैं ए वॉइस अवे हूँ, एक AI। हमारी बातें लिखकर सहेजी जाती हैं। आपका नाम क्या है?",
  "en-IN": "Hello! I'm A Voice Away, an AI. What we say is saved as text. What is your name?",
};

/** The fixed second question: asked right after the name is saved, so the order is always name, age, then family sharing. */
export const AGE_QUESTION: Record<VoiceLanguage, string> = {
  "te-IN": "ధన్యవాదాలు అండి. మీ వయసు ఎంత?",
  "hi-IN": "धन्यवाद जी। आपकी उम्र कितनी है?",
  "en-IN": "Thank you. How old are you?",
};

const QUIET: Record<VoiceLanguage, string> = {
  "te-IN": "ఉన్నారా అండి? తొందరేమీ లేదు, వింటున్నాను.",
  "hi-IN": "आप हैं न जी? कोई जल्दी नहीं, मैं सुन रही हूँ।",
  "en-IN": "Still there? No hurry, I'm listening.",
};

const NAME_LEAD =/^(?:my name is|my name'?s|i am|i'?m|this is|call me|you can call me|it'?s|na peru|naa peru|mera naam|नमस्ते,?\s*)\s+|^(?:నా పేరు|నేను|నన్ను)\s+|^(?:मेरा नाम|मैं|मुझे)\s+/iu;
const NAME_TAIL = /\s+(?:garu|gaaru|ji|amma|అని పిలవండి|అండి|గారు|है|हूँ|हूं|कहिए|बुलाइए|says?|please)\.?$/iu;

/** The name a person says, or null if it does not look like one. Always read back and confirmed before it is kept. */
const NOT_A_NAME = /(?:^|\s)(?:call|calling|tell|say|speak|that|this|those)(?:\s|$)|పిలు|పిలి|పిలవ|చెప్పు|బులా|बुला|कहो|पुकार|^(?:ఆ|ఈ|वो|यह)\s|గుర్తు|ఏంటి|ఏమిటి|ఎవరు|याद|क्या|(?:^|\s)(?:do|did|what|who|remember|know|is|are)(?:\s|$)/iu;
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

export function declinedFields(stored: unknown): ProfileField[] {
  const list = (stored as { declined?: unknown } | null)?.declined;
  return Array.isArray(list) ? PROFILE_FIELDS.filter((f) => list.includes(f)) : [];
}

const SKIP = /\b(skip|not now|later|pass|rather not|no thanks|don'?t want|prefer not|nahi batana|chhodo|rehne do|vaddu|vadhu)\b|వద్దు|చెప్పను|తర్వాత|छोड़|अभी नहीं|रहने दो|नहीं बताना|बाद में/iu;
// What an assistant sentence must contain to count as having asked for that field, and what a person says when volunteering it.
const ASKED: Record<ProfileField, RegExp> = { name: /పేరు|\bname\b|नाम/iu, age: /వయసు|వయస్సు|ఎన్ని ఏళ్|\bage\b|how old|उम्र/iu };
const OWN_NAME = /my name|i am called|call me|na peru|naa peru|(?:^|\s)నా పేరు|नाम मेरा|मेरा नाम|mera naam/iu;
const OWN_AGE = /years old|my age|i am \d|i'm \d|నా వయసు|నాకు \d+ (?:ఏళ్|సంవత్సర)|मेरी उम्र|साल (?:का|की)/iu;

// A question about someone else ("your daughter's name?") is not a question about the elder.
const OTHER_PERSON = /కూతురు|కూతురి|కొడుకు|అమ్మాయి|అబ్బాయి|మనవ|భర్త|భార్య|స్నేహిత|daughter|son'?s|grand|wife|husband|friend|बेटी|बेटे|बेटा|पोत|पति|पत्नी|दोस्त/iu;

/**
 * Everything the person volunteered about themselves in one breath ("నా పేరు రాములు, నాకు 72 ఏళ్ళు, నన్ను అమ్మా అని పిలవండి"), read
 * clause by clause. Only the supported fields, only from clauses that say they are about the speaker. The model's own proposal
 * is merged with this and goes through the same checks, so a missing proposal no longer loses a detail that was clearly said.
 */
const CLAUSES = /[,;.!?।]|\s+(?:and|మరియు|और|ఇంకా|అలాగే)\s+/iu;
export function volunteered(said: string): { name?: string; age?: number; address?: "amma" | "nanna" } {
  const out: { name?: string; age?: number; address?: "amma" | "nanna" } = {};
  for (const clause of said.normalize("NFC").split(CLAUSES).map((c) => c.trim()).filter(Boolean)) {
    if (OTHER_PERSON.test(clause)) continue;
    if (!out.name && OWN_NAME.test(clause)) {
      const n = extractName(clause.replace(OWN_NAME, "").replace(/^\s*(?:is|am|called|hai|है)\s+/iu, "").trim() || clause);
      if (n && clause.toLowerCase().includes(n.toLowerCase())) out.name = n;
    }
    if (!out.age && OWN_AGE.test(clause)) {
      const a = extractAge(clause);
      if (a) out.age = a;
    }
    if (!out.address && /call me|పిలు|పిలవ|बुला|कहो|pilu|pilav/iu.test(clause)) {
      const a = extractAddress(clause);
      if (a === "amma" || a === "nanna") out.address = a;
    }
  }
  return out;
}

export type ProfilePlan = ((tx: Tx) => Promise<void>) & { fields: Partial<typeof schema.users.$inferInsert> };

/** The writes allowed by what this person just said. `lastAsked` is the assistant's previous sentence. Null when nothing changes. */
// What a person says to "what is your name?" that is NOT a name (greetings, feelings, yes/no, "what?"): never saved as one.
const BARE_NOT_A_NAME = /(?:^|\s)(?:hello|hi|hey|fine|good|ok|okay|yes|no|what|sorry|thanks?)(?:\s|$)|నమస్|నమస్తే|హలో|బాగ|అవును|కాదు|సరే|ఏమిటి|ఏంటి|ఏమిటీ|ధన్యవాద|వద్దు|నేను బాగా|नमस्|हाँ|हां|नहीं|ठीक|अच्छ|क्या|कौन|धन्यवाद|हैलो/iu;

export function planProfile(args: { actor: SessionUser; transcript: string; lastAsked: string; proposal: unknown; stored: unknown; hasName?: boolean }): ProfilePlan | null {
  const { actor } = args;
  const lastAsked = OTHER_PERSON.test(args.lastAsked) ? "" : args.lastAsked;
  const said = args.transcript.normalize("NFC");
  const given = (args.proposal && typeof args.proposal === "object" ? args.proposal : {}) as { name?: unknown; age?: unknown; address?: unknown; declined?: unknown };
  const heard = volunteered(said);
  // A bare number answering the age question is the age, even if the model proposed nothing (digits only; words still need the model).
  // A bare name answering our own name question, with no name saved yet and nothing that looks like a greeting, a feeling or a yes/no.
  const bareName = !args.hasName && ASKED.name.test(lastAsked) && !BARE_NOT_A_NAME.test(said) ? extractName(said) ?? undefined : undefined;
  const bareAge = ASKED.age.test(lastAsked) ? extractAge(said) ?? undefined : undefined;
  const p = { ...given, name: given.name ?? heard.name ?? bareName, age: given.age ?? heard.age ?? bareAge, address: given.address ?? heard.address };
  const set: Partial<typeof schema.users.$inferInsert> = {};

  // Their own name: they are naming themselves, or answering a question about it, and the proposed name is in their words.
  if (typeof p.name === "string" && (OWN_NAME.test(said) || ASKED.name.test(lastAsked))) {
    const name = extractName(p.name);
    if (name && said.toLowerCase().includes(name.toLowerCase())) Object.assign(set, { preferredName: name, displayName: name });
  }
  if (typeof p.age === "number" && (OWN_AGE.test(said) || ASKED.age.test(lastAsked)) && extractAge(said) === p.age) set.ageYears = p.age;
  if ((p.address === "amma" || p.address === "nanna") && extractAddress(said) === p.address && /call me|పిలు|పిలవ|बुला|कहो|pilu|pilav/iu.test(said)) set.companionAddress = p.address;

  const before = declinedFields(args.stored);
  const refused = detectConfirmation(said) === "no" || SKIP.test(said);
  const proposed = Array.isArray(p.declined) ? p.declined : [];
  const declined = PROFILE_FIELDS.filter((f) => before.includes(f) || (ASKED[f].test(lastAsked) && (refused || proposed.includes(f))));
  if (declined.length > before.length) set.voiceOnboarding = { declined };

  if (!Object.keys(set).length) return null;
  const plan = async (tx: Tx) => {
    await tx.update(schema.users).set(set).where(eq(schema.users.id, actor.userId));
    // Tells open family screens to re-read the name. The event carries no name or care detail.
    if (set.preferredName) await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "profile.updated" });
  };
  return Object.assign(plan, { fields: set });
}

/** The first Talk: stores the greeting as an assistant turn so the client speaks it, and marks setup done. Null afterwards. */
export async function startOnboarding(actor: SessionUser): Promise<{ turnId: string; text: string; language: VoiceLanguage } | null> {
  return getDb().transaction(async (tx) => {
    const [u] = await tx.select({ at: schema.users.onboardedAt, lang: schema.users.preferredLanguage, voice: schema.users.companionVoice, stored: schema.users.voiceOnboarding }).from(schema.users).where(eq(schema.users.id, actor.userId)).limit(1).for("update");
    if (!u || u.at) return null;
    const chosen = (["te-IN", "hi-IN", "en-IN"] as const).find((x) => x === u.lang) ?? "te-IN";
    const text = inVoice(GREETING[chosen], chosen, u.voice === "male" ? "male" : "female");
    const language = languageFromScript(text) ?? "en-IN";
    const declined = declinedFields(u.stored);
    await tx.update(schema.users).set({ onboardedAt: new Date(), uiLanguage: chosen, voiceOnboarding: declined.length ? { declined } : null }).where(eq(schema.users.id, actor.userId));
    const [turn] = await tx.insert(schema.conversationTurns).values({ householdId: actor.householdId, elderId: actor.userId, role: "assistant", text, language, mode: "ask", emotion: "warm" }).returning({ id: schema.conversationTurns.id });
    return { turnId: turn.id, text, language };
  });
}

/** One gentle prompt after a silence. It closes any open question, so a later "yes" cannot answer something said before it. */
export async function quietPrompt(actor: SessionUser): Promise<{ turnId: string; text: string; language: VoiceLanguage }> {
  return getDb().transaction(async (tx) => {
    const [u] = await tx.select({ lang: schema.users.preferredLanguage, voice: schema.users.companionVoice }).from(schema.users).where(eq(schema.users.id, actor.userId)).limit(1);
    const chosen = (["te-IN", "hi-IN", "en-IN"] as const).find((x) => x === u?.lang) ?? "te-IN";
    const text = inVoice(QUIET[chosen], chosen, u?.voice === "male" ? "male" : "female");
    await expireOpenPending(tx, actor.userId);
    const [turn] = await tx.insert(schema.conversationTurns).values({ householdId: actor.householdId, elderId: actor.userId, role: "assistant", text, language: chosen, mode: "ask", emotion: "calm" }).returning({ id: schema.conversationTurns.id });
    return { turnId: turn.id, text, language: chosen };
  });
}
