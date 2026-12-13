import type { SessionUser, Tx } from "@/server/auth/sessions";
import { applyConsent } from "@/server/consent";
import { schema } from "@/server/db";
import type { VoiceLanguage } from "@/server/voice/language";
import { detectConfirmation } from "./confirmation";
import { expireOpenPending, type CarePlan } from "./service";
import { hasActiveConsent } from "@/server/consent";
import { and, eq, gt, sql } from "drizzle-orm";
import { getDb } from "@/server/db";

/**
 * Yes or no to a specific pending question, and the spoken form of family-sharing consent. Sharing is granted only by a
 * clear yes to the fixed question below: never by casual agreement, and never because the conversation model says so.
 */
export const SHARE_PENDING = "share_consent";

// "ఆ గుర్తుపెట్టుకో" is a yes that repeats the verb of the question. The verb is removed and what is left must still be a yes.
const VERBS = {
  memory: /గుర్తు\s*(?:పెట్టుకో|ఉంచుకో)(?:ండి)?|గుర్తుంచుకో(?:ండి)?|మర్చిపోవద్దు|మరచిపోవద్దు|gurthu?\s*pettuko(?:ndi)?|remember (?:it|that)|याद\s*रख(?:ो|ना|िए|ें|\s*लो)?|yaad\s*rakh(?:o|na|iye)?/giu,
  share: /(?:వాళ్ళకి|వాళ్లకి|వారికి)?\s*(?:పంచుకో(?:ండి)?|చెప్పండి|చెప్పు|చెప్పొచ్చు)|panchuko(?:ndi)?|cheppandi|cheppu|share(?: it| with them)?|(?:उन्हें|उनको)?\s*बता\s*(?:दो|दीजिए|ओ)/giu,
};

// A natural "yes" to "may I share this with your family?" that is not a bare yes word: "you may share", "పంచుకోవచ్చు", "बता सकते हैं".
const SHARE_OK = /పంచుకోవచ్చు|పంచుకోండి|చెప్పొచ్చు|చెప్పవచ్చు|చెప్పచ్చు|చూపించవచ్చు|చూపించండి|తెలియజేయవచ్చు|बता सकते|दिखा सकते|दिखा दीजिए|बता दीजिए|\b(?:you (?:can|may) share|go ahead and share|share it)\b/iu;
/** The elder asks, unprompted, for the family to be told ("tell my family too"): the fixed sharing question follows. */
export const looksLikeShareRequest = (transcript: string) =>
  /(?:కుటుంబం|కుటుంబ|ఇంట్లో|పిల్లల|అబ్బాయి|కొడుకు|కూతురు)\S*\s+(?:వాళ్ళ\S*|వాళ్ల\S*|వారి\S*)?\s*(?:కూడా\s+)?(?:తెలియజేయ\S*|చెప్పండి|చెప్పు\b)|(?:परिवार|घर वालों|बेटे)\S*\s+(?:को\s+)?(?:भी\s+)?(?:बता\S*|सूचित\S*)|\btell (?:my )?(?:family|son|daughter)\b/iu.test(transcript.normalize("NFC"));

export function answerTo(kind: "memory" | "share", transcript: string): "yes" | "no" | null {
  const text = transcript.normalize("NFC");
  const plain = detectConfirmation(text);
  if (plain === "no") return "no";
  // Checked on the whole sentence, before any verb is removed: words that refuse are never a yes.
  if (soundsLikeRefusal(text)) return null;
  if (plain) return plain;
  if (kind === "share" && SHARE_OK.test(text)) return "yes";
  const rest = text.replace(VERBS[kind], " ");
  if (rest === text) return null;
  const left = rest.replace(/[\s.,!?।]+/g, " ").trim();
  // For memory the verb alone is the instruction itself ("గుర్తుపెట్టుకో"). For sharing a yes word is also needed: "చెప్పు" alone can mean "tell me".
  if (!left) return kind === "memory" ? "yes" : null;
  return detectConfirmation(left) === "yes" ? "yes" : null;
}

const NEGATION = /వద్దు|కాదు|లేదు|\b(?:no|not|don'?t|never|vaddu|kaadu|nahi|mat)\b|नहीं|मत/iu;
/** A model's "yes" is never accepted over words that refuse. */
export const soundsLikeRefusal = (transcript: string) => NEGATION.test(transcript.normalize("NFC").replace(/మర్చిపోవద్దు|మరచిపోవద్దు/gu, " "));

const T = (l: VoiceLanguage, te: string, hi: string, en: string) => (l === "te-IN" ? te : l === "hi-IN" ? hi : en);
const QUESTION = (l: VoiceLanguage) =>
  T(
    l,
    "మీ మందుల గురించి, మీ ఆరోగ్యం గురించి మీరు నాకు చెప్పినవి మీ కుటుంబంతో పంచుకోవచ్చా అండి? మీరు ఎప్పుడైనా ఆపమని చెప్పవచ్చు. అవునా, కాదా?",
    "आपने मुझे अपनी दवाओं और सेहत के बारे में जो बताया, क्या वह आपके घर वालों को दिखाया जाए जी? आप कभी भी रोकने को कह सकते हैं। हाँ या नहीं?",
    "May your family see what you tell me about your medicines and how you feel? You can stop this any time. Yes or no?",
  );
const say = (text: string, mode: "ask" | "continue" = "continue") => ({ text, mode, emotion: "warm" as const });

type C = { actor: SessionUser; language: VoiceLanguage; now: Date };

const ask = ({ actor, language, now }: C, again: boolean): CarePlan => ({
  reply: say(again ? T(language, "ఒక్క స్పష్టమైన మాట చెప్పండి: పంచుకోవచ్చా? అవునా, కాదా?", "साफ़ बताइए जी: दिखाऊँ? हाँ या नहीं?", "Just to be sure: may I share it? Yes or no?") : QUESTION(language), "ask"),
  outcome: { kind: "confirmation_needed", detail: { sharing: "ask" } },
  apply: async (tx) => {
    await expireOpenPending(tx, actor.userId);
    await tx.insert(schema.pendingCareActions).values({ householdId: actor.householdId, elderId: actor.userId, kind: SHARE_PENDING, payload: { again }, expiresAt: new Date(now.getTime() + 5 * 60_000) });
  },
});

/** The model noticed the person wants to start or stop sharing. Starting only asks; stopping is the safe direction and applies at once. */
export function planSharingRequest(c: C, want: "start" | "stop", active: boolean): CarePlan {
  const l = c.language;
  if (want === "stop")
    return {
      reply: say(T(l, "సరే, ఇకపై మీ కుటుంబంతో పంచుకోను.", "ठीक है, अब परिवार के साथ साझा नहीं होगा।", "Okay, nothing more will be shared with your family.")),
      outcome: { kind: "recorded", detail: { sharing: "stopped" } },
      apply: (tx) => applyConsent(tx, c.actor, false),
    };
  if (active) return { reply: say(T(l, "మీ కుటుంబంతో పంచుకోవడం ఇప్పటికే ఆన్‌లో ఉంది.", "परिवार के साथ साझा करना पहले से चालू है।", "Sharing with your family is already on.")), outcome: { kind: "answered", detail: { sharing: "already" } } };
  return ask(c, false);
}

/** The answer to the sharing question. Null means they moved on: nothing is granted and the conversation continues. */
export function planSharingAnswer(c: C, row: { id: string; payload: unknown }, answer: "yes" | "no" | "unclear"): CarePlan | null {
  const l = c.language;
  if (answer === "unclear") return (row.payload as { again?: boolean }).again ? null : ask(c, true);
  const close = (tx: Tx) => tx.update(schema.pendingCareActions).set({ state: answer === "yes" ? "confirmed" : "declined", resolvedAt: sql`now()` }).where(and(eq(schema.pendingCareActions.id, row.id), eq(schema.pendingCareActions.state, "pending"))).returning({ id: schema.pendingCareActions.id });
  return {
    reply: say(
      answer === "yes"
        ? T(l, "సరే, ఇకపై మీరు చెప్పే మందుల, ఆరోగ్య విషయాలు మీ కుటుంబానికి కనిపిస్తాయి.", "ठीक है, अब आपकी दवा और सेहत की बातें परिवार को दिखेंगी।", "Okay, your family can now see what you tell me about medicines and how you feel.")
        : T(l, "సరే, పంచుకోవడం లేదు.", "ठीक है, साझा नहीं किया जा रहा।", "Okay, nothing is being shared."),
    ),
    outcome: { kind: answer === "yes" ? "recorded" : "declined", detail: { sharing: answer } },
    apply: async (tx) => {
      if ((await close(tx)).length && answer === "yes") await applyConsent(tx, c.actor, true);
    },
  };
}

/** A medicine or wellness record was just saved. */
export const isCareRecord = (plan: CarePlan | null) => Boolean(plan && (plan.outcome.kind === "noted" || ((plan.outcome.kind === "recorded" || plan.outcome.kind === "changed") && plan.outcome.detail?.medicationId)));

/** Family cannot see anything until the elder agrees, so the first saved record is followed by the question (not again for a day after a no). */
export async function shouldAskShare(actor: SessionUser, now: Date) {
  if (await hasActiveConsent(actor.householdId)) return false;
  const p = schema.pendingCareActions;
  const [no] = await getDb().select({ id: p.id }).from(p).where(and(eq(p.elderId, actor.userId), eq(p.kind, SHARE_PENDING), eq(p.state, "declined"), gt(p.resolvedAt, new Date(now.getTime() - 24 * 3600_000)))).limit(1);
  return !no;
}

/** The same plan, with the sharing question spoken right after it and left open for a yes or no. */
export function withShareAsk(c: C, plan: CarePlan): CarePlan {
  const q = ask(c, false);
  const text = QUESTION(c.language);
  return {
    ...plan,
    ...(plan.reply ? { reply: { ...plan.reply, text: `${plan.reply.text} ${text}`, mode: "ask" as const } } : { appendNote: `${plan.appendNote ?? ""} ${text}`.trim() }),
    apply: async (tx, x) => {
      await plan.apply?.(tx, x);
      await q.apply!(tx, x);
    },
  };
}
