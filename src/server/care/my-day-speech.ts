import { and, asc, eq } from "drizzle-orm";
import type { SessionUser } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import type { VoiceLanguage } from "@/server/voice/language";
import { listMemories, memoryConsentActive } from "./memory";
import { getMyDay, type DaySlot } from "./my-day";
import type { CarePlan } from "./service";

/**
 * My Day by natural speech: "what medicines do I have today", "who is coming", "what did I tell you today". Answered from
 * the same records as the My Day screen (getMyDay) with fixed sentences and NO model call. Read-only. It never says "missed"
 * or "verified": a slot is what the elder said, "later", or "not told yet". Family plans are only what the elder asked to be
 * remembered (memory visits), never anything a caregiver typed.
 */
const T = (l: VoiceLanguage, te: string, hi: string, en: string) => (l === "te-IN" ? te : l === "hi-IN" ? hi : en);

const TODAY = /today|aaj|ee\s?roju|ఈ\s?రోజు|आज/iu;
const MEDS = /medicines?|medication|tablets?|pills?|dawai|dawa|davai|mandulu|mandu|మందు\w*|టాబ్లెట్\w*|మాత్ర\w*|दवा\w*|गोली/iu;
const ASK = /\b(what|which|list|tell|schedule|plan|left|pending|next|have)\b|\bem[iu]?\b|\byem[iu]\b|\bev[iu]\b|ఏ\b|ఏవి|ఏమి|ఏమిటి|చెప్పు|क्या|कौन|कितनी|बताओ|बताइए|batao|kya\b/iu;
const STATEMENT = /\b(took|taken|had|ate|finished)\b|vesukunna|vesukunanu|వేసుకున్న|వేసుకోలేదు|ले ली|खा ली|नहीं ली|नहीं खाई/iu;
const DAY = /\bmy day\b|\bmy schedule\b|schedule for today|today'?s (schedule|plan)|నా రోజు|నా షెడ్యూల్|मेरा दिन|मेरा शेड्यूल|aaj ka din|mera din|naa roju|nā roju/iu;
const FAMILY = /who('?s| is| will be)? (coming|visiting)|anyone (coming|visiting)|any visitors?|ఎవరు వస్తున్నారు|ఎవరైనా వస్తున్నారా|कौन आ रहा|कोई आ रहा|koi aa raha|evaru vastunnaru/iu;
const FEELING = /how (have|am|was) i (been )?feeling today|what did i tell you (about how i feel )?today|ఈరోజు నేను ఏమి చెప్పాను|आज मैंने क्या बताया|aaj maine kya bataya/iu;

/** overview: they asked to SEE or hear about their day as a whole ("show my day"), not about medicines: the screen opens and fixed words say so, whatever else is open. */
/** Asking to SEE something ("show", "open"), as opposed to asking to be told. */
const SHOW = /\b(show|open|display|chupinchu\w*|chupinchandi|dikha\w*|khol\w*|go to|take me)\b|చూపించ\w*|తెరవ\w*|తెరువ\w*|दिखा\w*|खोल\w*/iu;

export type MyDayAsk = { schedule: boolean; family: boolean; feeling: boolean; overview: boolean };
export function myDayAsk(transcript: string): MyDayAsk | null {
  const t = transcript.normalize("NFC");
  const schedule = DAY.test(t) || (TODAY.test(t) && MEDS.test(t) && ASK.test(t) && !STATEMENT.test(t));
  const family = FAMILY.test(t);
  const feeling = FEELING.test(t);
  const overview = DAY.test(t) && SHOW.test(t) && !MEDS.test(t) && !family && !feeling;
  return schedule || family || feeling ? { schedule, family, feeling, overview } : null;
}

const SLOT = { morning: ["ఉదయం", "सुबह", "Morning"], afternoon: ["మధ్యాహ్నం", "दोपहर", "Afternoon"], evening: ["సాయంత్రం", "शाम", "Evening"], night: ["రాత్రి", "रात", "Night"] } as const;
const slotName = (l: VoiceLanguage, s: DaySlot["slot"]) => SLOT[s][l === "te-IN" ? 0 : l === "hi-IN" ? 1 : 2];
const state = (l: VoiceLanguage, s: DaySlot["state"]) =>
  ({
    reported_taken: T(l, "వేసుకున్నానని మీరు చెప్పారు", "आपने बताया कि ले ली", "you told me you took it"),
    reported_not_taken: T(l, "వేసుకోలేదని మీరు చెప్పారు", "आपने बताया कि नहीं ली", "you told me you did not take it"),
    later: T(l, "ఇంకా సమయం ఉంది", "अभी समय है", "later today"),
    not_told_yet: T(l, "ఇంకా మీరు చెప్పలేదు", "अभी आपने नहीं बताया", "I haven't heard yet"),
  })[s];

const scheduleText = (l: VoiceLanguage, slots: DaySlot[]) =>
  slots.length === 0
    ? T(l, "ఈరోజుకి మీ జాబితాలో మందులేమీ లేవు.", "आज की सूची में कोई दवा नहीं है।", "There are no medicines on your list for today.")
    : `${T(l, "ఈరోజు:", "आज:", "Today:")} ${slots.map((s) => `${slotName(l, s.slot)}${s.dueTime ? ` ${s.dueTime}` : ""}, ${s.medication}, ${state(l, s.state)}`).join("; ")}.`;

const familyText = (l: VoiceLanguage, visits: { label: string; value: string }[], consent: boolean) =>
  visits.length
    ? `${T(l, "మీరు చెప్పినవి నాకు గుర్తున్నాయి:", "आपने जो बताया वह याद है:", "Here is what you told me:")} ${visits.map((v) => v.value).join("; ")}.`
    : T(
        l,
        consent ? "ఎవరైనా వస్తున్నారని మీరు నాకు చెప్పలేదు." : "ఎవరైనా వస్తున్నారని నాకు తెలియదు. మీరు చెప్తే, గుర్తు పెట్టుకోమంటారా అని అడుగుతాను.",
        consent ? "आपने मुझे किसी के आने के बारे में नहीं बताया।" : "मुझे किसी के आने की जानकारी नहीं है। आप बताएँगे तो याद रखने से पहले आपसे पूछा जाएगा।",
        consent ? "You haven't told me about anyone coming." : "I don't know about any visits. If you tell me, I will ask before remembering.",
      );

const feelingText = (l: VoiceLanguage, labels: string[]) =>
  labels.length
    ? `${T(l, "ఈరోజు మీరు చెప్పినవి:", "आज आपने बताया:", "Today you told me:")} ${labels.join(", ")}.`
    : T(l, "ఈరోజు మీరు ఇంకా ఏమీ చెప్పలేదు. ఎలా ఉన్నారో చెప్తారా?", "आज आपने अभी कुछ नहीं बताया। कैसा लग रहा है?", "You haven't told me how you feel today. How are you feeling?");

export async function planMyDaySpeech(actor: SessionUser, ask: MyDayAsk, language: VoiceLanguage, now: Date): Promise<CarePlan | null> {
  const db = getDb();
  const day = await getMyDay(actor, now);
  const parts: string[] = [];
  if (ask.schedule) parts.push(scheduleText(language, day.slots));
  if (ask.family) {
    const consent = await memoryConsentActive(db, actor.userId);
    const visits = consent ? (await listMemories(db, actor.userId)).filter((m) => m.kind === "visit") : [];
    // No stored plan: not answered here. The model answers from this conversation's own history (short-term context), never from the consented store.
    if (visits.length) parts.push(familyText(language, visits, consent));
  }
  if (ask.feeling) {
    const w = schema.wellnessEvents;
    const rows = await db.select({ label: w.label }).from(w).where(and(eq(w.householdId, actor.householdId), eq(w.elderId, actor.userId), eq(w.localDate, day.date))).orderBy(asc(w.createdAt));
    parts.push(feelingText(language, [...new Set(rows.map((r) => r.label))]));
  }
  if (!parts.length) return null;
  return { reply: { text: parts.join(" "), mode: "continue", emotion: "warm" }, outcome: { kind: "answered", detail: { myDay: Object.entries(ask).filter(([, v]) => v).map(([k]) => k) } } };
}
