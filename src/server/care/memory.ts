import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "@/server/db";
import { schema } from "@/server/db";
import type { Tx } from "@/server/auth/sessions";
import { appendCareEvent } from "@/server/events";
import type { ChatProvider } from "@/server/providers/types";
import type { VoiceLanguage } from "@/server/voice/language";
import type { CarePlan, PendingRow } from "./service";
import { expireOpenPending } from "./service";

/**
 * Consent-based memory across conversations. What may be remembered is a closed list (family, preferred name, language,
 * upcoming visits, everyday routines). Nothing is stored until the elder says yes to a sentence that names exactly what will
 * be kept, health details are refused, raw conversation is never stored, and the elder can hear, correct or delete it all
 * by voice. A model only PROPOSES the fields; the checks below decide. Caregivers never see memories.
 */
export const MEMORY_CONSENT_KIND = "remember_preferences";
export const MEMORY_KINDS = ["family", "preferred_name", "language", "visit", "routine", "interest"] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];
export const MEMORY_PENDING_MINUTES = 5;

type C = { db: Db | Tx; householdId: string; elderId: string; now: Date; language: VoiceLanguage };
type Proposal = { kind: MemoryKind; label: string; value: string };
type MemoryPayload = { op: "remember"; kind: MemoryKind; label: string; value: string; grantConsent: boolean } | { op: "forget"; id: string } | { op: "forget_all" };

const T = (l: VoiceLanguage, te: string, hi: string, en: string) => (l === "te-IN" ? te : l === "hi-IN" ? hi : en);
const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

// ── what counts as a memory request (cheap, deterministic; the model is asked only after one of these matches) ──
const REMEMBER = /(?<!don'?t |can'?t |cannot |didn'?t |do you |did you |not )\bremember (that|my|me|the|i|we|she|he|her|his|it|our)\b|keep in mind|గుర్తుంచుకో|గుర్తు\s*ఉంచుకో|గుర్తు\s*పెట్టుకో|याद\s*रख|yaad\s*rakh|gurthu?\s*pettuko|gurtunchuko|మర్చిపో\s*వద్దు|మరచిపో\s*వద్దు/iu;
const LIST = /what do you (remember|know) about me|what (have|did) i (told|asked) you to remember|what('?s| is) (saved|stored|remembered) about me|నా గురించి.*(గుర్తు|తెలుసు)|మీకు.*గుర్తుంది|मेरे बारे में.*(याद|पता)|kya yaad hai/iu;
const FORGET = /(?<!don'?t |do not |never )\bforget (about |my |that |what |everything|all)|delete (what|my|everything|all)|stop remembering|మర్చిపో(?!\s*వద్దు)|మరచిపో(?!\s*వద్దు)|తొలగించు|भूल\s*जा|भुला\s*दो|हटा\s*दो/iu;
const ALL = /everything|all (of )?(it|that|my)|అన్నీ|सब(\s|$)|సర్వం/iu;

// "Actually her name is Padma, not Lakshmi": a correction counts as a memory request only when it is about something already stored.
const CORRECT = /\b(actually|no no|correction|i meant|kaadu|kadu|nahin nahin|daraasal)\b|కాదు|दरअसल|गलत|नहीं नहीं/iu;
export const isMemoryCorrection = (transcript: string, stored: { label: string; value: string }[]) => {
  const t = transcript.normalize("NFC");
  if (!CORRECT.test(t) || mentionsHealth(t)) return false;
  const said = new Set(tokens(t));
  return stored.some((m) => [...tokens(m.label), ...tokens(m.value)].some((w) => said.has(w)));
};
export const mayBeMemoryCorrection = (transcript: string) => CORRECT.test(transcript.normalize("NFC"));

export const isMemoryRequest = (transcript: string) => {
  const t = transcript.normalize("NFC");
  return LIST.test(t) || FORGET.test(t) || (REMEMBER.test(t) && !/[?？]\s*$/.test(t.trim()));
};

// Health details are not kept here: they go through the medicine and wellbeing flow, with its own confirmation and sharing rules.
const HEALTH = /\b(tablets?|pills?|medicines?|medication|dose|doses|injection|bp|blood|sugar|diabet\w*|cancer|heart|pain|fever|surgery|operation|disease|illness|hospital|diagnos\w*|prescription|symptoms?|allerg\w*)\b|మాత్ర|మందు|టాబ్లెట్|నొప్పి|జ్వరం|షుగర్|బీపీ|గుండె|రక్త|ఆపరేషన్|జబ్బు|दवा|गोली|दवाई|दर्द|बुखार|शुगर|बीपी|दिल|ऑपरेशन|बीमारी|खून/iu;
export const mentionsHealth = (s: string) => HEALTH.test(s.normalize("NFC"));

const tokens = (s: string) => norm(s).split(" ").filter((w) => w.length > 1);
/** The model may not invent: every proposed value must share at least one real word with what the person said. */
const grounded = (transcript: string, value: string) => {
  const said = new Set(tokens(transcript));
  return tokens(value).some((w) => said.has(w));
};

/** Validates a model proposal. Returns null for anything outside the closed list, too long, health-related or not in the person's own words. */
export function checkProposal(transcript: string, raw: unknown): Proposal | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.op !== "remember" || typeof r.kind !== "string" || typeof r.label !== "string" || typeof r.value !== "string") return null;
  if (!(MEMORY_KINDS as readonly string[]).includes(r.kind)) return null;
  const label = r.label.trim().replace(/\s+/g, " ");
  const value = r.value.trim().replace(/\s+/g, " ");
  if (!label || !value || label.length > 40 || value.length > 100) return null;
  if (mentionsHealth(label) || mentionsHealth(value) || mentionsHealth(transcript)) return null;
  if (!grounded(transcript, value)) return null;
  return { kind: r.kind as MemoryKind, label, value };
}

export async function extractMemory(chat: ChatProvider, transcript: string, signal?: AbortSignal): Promise<Proposal | null> {
  const raw = await chat.reply({
    system: [
      "An older person (Telugu, Hindi, English or a mix) asked an assistant to remember something. Decide WHAT, using only their own words.",
      'Answer with ONLY a JSON object: {"op":"remember","kind":"family"|"preferred_name"|"language"|"visit"|"routine"|"interest","label":"short label","value":"the thing, copied from their words"} or {"op":"none"}.',
      "interest = something they enjoy (label is the thing, value is a few of their words). family = a relative or friend's name (label is the relationship, value is the name). preferred_name = what they like to be called. language = the language they like to talk in. visit = someone coming or something planned on a day (label is the day or person). routine = an everyday habit (label is the habit).",
      'Never invent anything. If it is about health, medicines, symptoms or anything medical, answer {"op":"none"}.',
      '"remember that my daughter is Priya" -> {"op":"remember","kind":"family","label":"daughter","value":"Priya"}',
      '"call me Amma" -> {"op":"remember","kind":"preferred_name","label":"name","value":"Amma"}',
      '"my grandson Ravi is coming on Sunday, remember" -> {"op":"remember","kind":"visit","label":"Ravi visit","value":"Ravi is coming on Sunday"}',
      '"నా కూతురు పేరు ప్రియ, గుర్తుంచుకో" -> {"op":"remember","kind":"family","label":"కూతురు","value":"ప్రియ"}',
      '"मैं रोज़ सुबह सैर पर जाती हूँ, याद रखना" -> {"op":"remember","kind":"routine","label":"सुबह की सैर","value":"रोज़ सुबह सैर"}',
      '"actually my daughter is Padma, not Lakshmi" (when they had said Lakshmi) -> {"op":"remember","kind":"family","label":"daughter","value":"Padma"}',
      '"remember my BP tablet" -> {"op":"none"}',
    ].join("\n"),
    messages: [{ role: "user", content: transcript }],
    signal,
  });
  const a = raw.indexOf("{");
  const b = raw.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    return checkProposal(transcript, JSON.parse(raw.slice(a, b + 1)));
  } catch {
    return null;
  }
}

// ── reads ──
export const memoryConsentActive = async (db: Db | Tx, elderId: string) =>
  Boolean((await db.select({ id: schema.consents.id }).from(schema.consents).where(and(eq(schema.consents.elderId, elderId), eq(schema.consents.kind, MEMORY_CONSENT_KIND), isNull(schema.consents.revokedAt))).limit(1))[0]);

export async function listMemories(db: Db | Tx, elderId: string) {
  return db.select({ id: schema.elderMemories.id, kind: schema.elderMemories.kind, label: schema.elderMemories.label, value: schema.elderMemories.value }).from(schema.elderMemories).where(eq(schema.elderMemories.elderId, elderId)).orderBy(asc(schema.elderMemories.kind), asc(schema.elderMemories.label));
}

/** The lines given to the conversation model, only while the elder's memory consent is active. */
export async function memoryPromptLines(db: Db | Tx, elderId: string): Promise<string[]> {
  if (!(await memoryConsentActive(db, elderId))) return [];
  return (await listMemories(db, elderId)).map((m) => `${m.label}: ${m.value}`);
}

// ── fixed sentences (never model output; Hindi kept free of the speaker's gender) ──
const say = (text: string, mode: "continue" | "ask" = "continue") => ({ text, mode, emotion: "warm" as const });
const P = {
  askRemember: (l: VoiceLanguage, p: Proposal, firstTime: boolean) =>
    T(
      l,
      `${firstTime ? "ఇది మీకు మాత్రమే, కుటుంబానికి కనిపించదు. " : ""}గుర్తు పెట్టుకోమంటారా: ${p.label}, ${p.value}?`,
      `${firstTime ? "आप जो बताएँगे वह याद रखा जा सकता है। यह सिर्फ़ आपके पास रहेगा, परिवार को नहीं दिखेगा, और जब चाहें भुलाने को कह सकते हैं। " : ""}याद रख लें: ${p.label}, ${p.value}?`,
      `${firstTime ? "I can remember things you tell me. They stay with you, your family can't see them, and you can ask me to forget them any time. " : ""}Shall I remember: ${p.label}, ${p.value}?`,
    ),
  saved: (l: VoiceLanguage) => T(l, "సరే, గుర్తు పెట్టుకున్నాను.", "ठीक है, याद रख लिया गया।", "Okay, I'll remember that."),
  notSaved: (l: VoiceLanguage) => T(l, "సరే, ఏమీ గుర్తు పెట్టుకోలేదు.", "ठीक है, कुछ याद नहीं रखा।", "Okay, I haven't kept anything."),
  health: (l: VoiceLanguage) => T(l, "ఆరోగ్య విషయాలు నేను ఇక్కడ గుర్తు పెట్టుకోను. మందుల గురించి, ఒంట్లో ఎలా ఉందో నాకు చెప్పండి, అవి వేరేగా రాసుకుంటాను.", "सेहत की बातें यहाँ याद नहीं रखी जातीं। दवा या तबीयत के बारे में बताइए, वह अलग से लिखा जाता है।", "I don't keep health details here. Tell me about medicines or how you feel and I'll note those in the usual way."),
  unclear: (l: VoiceLanguage) => T(l, "ఏమి గుర్తు పెట్టుకోవాలో సరిగ్గా అర్థం కాలేదు. ఉదాహరణకు: నా కూతురు పేరు ప్రియ, అని చెప్పండి.", "समझ नहीं आया कि क्या याद रखना है। जैसे: मेरी बेटी का नाम प्रिया है, ऐसा बताइए।", "I didn't catch what to remember. For example: my daughter is Priya."),
  nothing: (l: VoiceLanguage) => T(l, "మీరు ఇంకా ఏమీ గుర్తు పెట్టుకోమని చెప్పలేదు.", "अभी आपने कुछ याद रखने को नहीं कहा है।", "You haven't asked me to remember anything yet."),
  list: (l: VoiceLanguage, items: { label: string; value: string }[]) =>
    T(l, `మీరు చెప్పినవి నాకు గుర్తున్నవి: ${items.map((i) => `${i.label}, ${i.value}`).join("; ")}. ఏదైనా మార్చాలన్నా, మర్చిపోవాలన్నా చెప్పండి.`, `आपने जो बताया वह याद है: ${items.map((i) => `${i.label}, ${i.value}`).join("; ")}। कुछ बदलना या भुलाना हो तो बताइए।`, `Here is what you asked me to remember: ${items.map((i) => `${i.label}, ${i.value}`).join("; ")}. Tell me if you want to change or forget any of it.`),
  askForget: (l: VoiceLanguage, i: { label: string; value: string }) => T(l, `మర్చిపోమంటారా: ${i.label}, ${i.value}?`, `भुला दें: ${i.label}, ${i.value}?`, `Shall I forget: ${i.label}, ${i.value}?`),
  askForgetAll: (l: VoiceLanguage, n: number) => T(l, `మీరు చెప్పిన ${n} విషయాలన్నీ మర్చిపోమంటారా? ఇకపై ఏమీ గుర్తు పెట్టుకోను.`, `आपकी बताई ${n} बातें सब भुला दें? आगे कुछ याद नहीं रखा जाएगा।`, `Shall I forget all ${n} things you asked me to remember? I'll stop remembering until you say so.`),
  forgot: (l: VoiceLanguage) => T(l, "సరే, మర్చిపోయాను.", "ठीक है, भुला दिया गया।", "Done, I've forgotten it."),
  forgotAll: (l: VoiceLanguage) => T(l, "సరే, అన్నీ మర్చిపోయాను. ఇకపై ఏమీ గుర్తు పెట్టుకోను.", "ठीक है, सब भुला दिया गया। आगे कुछ याद नहीं रखा जाएगा।", "Done, I've forgotten everything and I'll stop remembering."),
  notFound: (l: VoiceLanguage) => T(l, "అలాంటిది నాకు గుర్తులేదు. 'నాకు ఏం గుర్తుంది' అని అడగండి.", "ऐसा कुछ याद नहीं है। 'मुझे क्या याद है' पूछकर देखिए।", "I don't have anything like that. Ask me what I remember and I'll tell you."),
  which: (l: VoiceLanguage, items: { label: string; value: string }[]) => T(l, `ఏది మర్చిపోవాలి? ${items.map((i) => i.label).join(" లేదా ")}?`, `कौन सी भुलानी है? ${items.map((i) => i.label).join(" या ")}?`, `Which one: ${items.map((i) => i.label).join(" or ")}?`),
};

const pending = (c: C, payload: MemoryPayload) => async (tx: Tx) => {
  await expireOpenPending(tx, c.elderId);
  await tx.insert(schema.pendingCareActions).values({ householdId: c.householdId, elderId: c.elderId, kind: "memory", payload, expiresAt: new Date(c.now.getTime() + MEMORY_PENDING_MINUTES * 60_000) });
};

/** A spoken request to remember, list or forget. Everything that changes data waits for a yes. */
export async function planMemoryRequest(c: C, transcript: string, chat: ChatProvider, signal?: AbortSignal): Promise<CarePlan> {
  const l = c.language;
  const text = transcript.normalize("NFC");
  const stored = await listMemories(c.db, c.elderId);

  if (LIST.test(text)) return { reply: say(stored.length ? P.list(l, stored) : P.nothing(l)), outcome: { kind: "answered", detail: { memory: "list", count: stored.length } } };

  if (FORGET.test(text)) {
    if (stored.length === 0) return { reply: say(P.nothing(l)), outcome: { kind: "answered", detail: { memory: "forget_none" } } };
    if (ALL.test(text)) return { reply: say(P.askForgetAll(l, stored.length), "ask"), outcome: { kind: "confirmation_needed", detail: { memory: "forget_all" } }, apply: pending(c, { op: "forget_all" }) };
    const said = new Set(tokens(text));
    const hits = stored.filter((m) => [...tokens(m.label), ...tokens(m.value)].some((w) => said.has(w)));
    if (hits.length === 1) return { reply: say(P.askForget(l, hits[0]), "ask"), outcome: { kind: "confirmation_needed", detail: { memory: "forget" } }, apply: pending(c, { op: "forget", id: hits[0].id }) };
    if (hits.length === 0) return { reply: say(P.notFound(l)), outcome: { kind: "answered", detail: { memory: "forget_not_found" } } };
    return { reply: say(P.which(l, hits), "ask"), outcome: { kind: "clarify", detail: { memory: "forget_which" } } };
  }

  // Remember (or correct: the same kind and label simply replaces the old value once the person says yes).
  if (mentionsHealth(text)) return { reply: say(P.health(l)), outcome: { kind: "ignored", detail: { reason: "memory_health_refused" } } };
  const proposal = await extractMemory(chat, text, signal).catch(() => null);
  if (!proposal) return { reply: say(P.unclear(l), "ask"), outcome: { kind: "clarify", detail: { reason: "memory_unclear" } } };
  const firstTime = !(await memoryConsentActive(c.db, c.elderId));
  return {
    reply: say(P.askRemember(l, proposal, firstTime), "ask"),
    outcome: { kind: "confirmation_needed", detail: { memory: "remember", kind: proposal.kind } },
    apply: pending(c, { op: "remember", ...proposal, grantConsent: firstTime }),
  };
}

/** The elder's plain yes or no to the question just asked. */
export async function planMemoryConfirmation(c: C, row: PendingRow, answer: "yes" | "no"): Promise<CarePlan> {
  const l = c.language;
  const p = row.payload as unknown as MemoryPayload;
  const claim = async (tx: Tx, state: "confirmed" | "declined") => {
    const r = await tx.update(schema.pendingCareActions).set({ state, resolvedAt: sql`now()` }).where(and(eq(schema.pendingCareActions.id, row.id), eq(schema.pendingCareActions.state, "pending"))).returning({ id: schema.pendingCareActions.id });
    return r.length > 0;
  };
  if (answer === "no") return { reply: say(P.notSaved(l)), outcome: { kind: "declined" }, apply: async (tx) => void (await claim(tx, "declined")) };
  if (p.op === "remember") {
    return {
      reply: say(P.saved(l)),
      outcome: { kind: "recorded", detail: { memory: "remember", kind: p.kind } },
      apply: async (tx) => {
        if (!(await claim(tx, "confirmed"))) return;
        if (p.grantConsent) await tx.insert(schema.consents).values({ householdId: c.householdId, elderId: c.elderId, kind: MEMORY_CONSENT_KIND, textVersion: "2026-11-29.memory.v1" }).onConflictDoNothing();
        await tx.insert(schema.elderMemories).values({ householdId: c.householdId, elderId: c.elderId, kind: p.kind, label: p.label, value: p.value }).onConflictDoUpdate({ target: [schema.elderMemories.elderId, schema.elderMemories.kind, schema.elderMemories.label], set: { value: p.value, updatedAt: new Date() } });
        await appendCareEvent(tx, { householdId: c.householdId, actorUserId: c.elderId, type: "memory.saved", payload: { kind: p.kind } }); // kind only, never the words
      },
    };
  }
  if (p.op === "forget") {
    return {
      reply: say(P.forgot(l)),
      outcome: { kind: "recorded", detail: { memory: "forget" } },
      apply: async (tx) => {
        if (!(await claim(tx, "confirmed"))) return;
        await tx.delete(schema.elderMemories).where(and(eq(schema.elderMemories.id, p.id), eq(schema.elderMemories.elderId, c.elderId)));
        await appendCareEvent(tx, { householdId: c.householdId, actorUserId: c.elderId, type: "memory.deleted", payload: { scope: "one" } });
      },
    };
  }
  return {
    reply: say(P.forgotAll(l)),
    outcome: { kind: "recorded", detail: { memory: "forget_all" } },
    apply: async (tx) => {
      if (!(await claim(tx, "confirmed"))) return;
      await deleteAllMemories(tx, c.householdId, c.elderId);
    },
  };
}

/** Deletes everything remembered and withdraws the memory consent. Used by the spoken "forget everything" and by the screen button. */
export async function deleteAllMemories(tx: Db | Tx, householdId: string, elderId: string) {
  await tx.delete(schema.elderMemories).where(eq(schema.elderMemories.elderId, elderId));
  await tx.update(schema.consents).set({ revokedAt: sql`now()` }).where(and(eq(schema.consents.elderId, elderId), eq(schema.consents.kind, MEMORY_CONSENT_KIND), isNull(schema.consents.revokedAt)));
  await appendCareEvent(tx, { householdId, actorUserId: elderId, type: "memory.deleted", payload: { scope: "all" } });
}

export async function deleteMemory(tx: Db | Tx, householdId: string, elderId: string, id: string) {
  const gone = await tx.delete(schema.elderMemories).where(and(eq(schema.elderMemories.id, id), eq(schema.elderMemories.elderId, elderId))).returning({ id: schema.elderMemories.id });
  if (gone.length) await appendCareEvent(tx, { householdId, actorUserId: elderId, type: "memory.deleted", payload: { scope: "one" } });
  return gone.length > 0;
}
