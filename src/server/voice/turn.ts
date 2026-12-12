import { and, desc, eq, gt } from "drizzle-orm";
import { log } from "@/server/log";
import { runInBackground } from "@/server/background";
import { getDb, schema } from "@/server/db";
import { requireRole, type SessionUser } from "@/server/auth/sessions";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { consumeRateLimit } from "@/server/rate-limit";
import type { ChatMessage, ChatProvider, Emotion, TtsProvider, VoiceProviders } from "@/server/providers/types";
import { conversationLanguage, languageFromRomanized, languageFromScript, languageFromText, replyDirective, replyMatchesLanguage, resolveLanguage, type VoiceLanguage } from "./language";
import { buildSystemPrompt } from "./prompt";
import { addressWord, getPersona, PACE_FACTOR } from "./persona";
import { endedWithQuestion, parseStructuredReply, shapeReply, type Mode } from "./reply-contract";
import { detectConfirmation, gateCare, inferQuery, mentionsMedicineWord, NOT_A_REPORT, parseCare, QUESTION, type CareIntent } from "@/server/care/intent";
import { extractMedicationReport } from "@/server/care/extract";
import { extractWellnessNotes, looksLikeWellnessNote, wellnessKindCount } from "@/server/care/wellness";
import { removeSaveClaims } from "@/server/care/claims";
import { phrases } from "@/server/care/phrases";
import { givesDiagnosis, givesMedicationDirective, isMedicationAdviceRequest, noDiagnosis, noMedicineAdvice } from "@/server/care/advice";
import { loadMedications, mentionsMedication } from "@/server/care/medications";
import { myDayAsk, planMyDaySpeech } from "@/server/care/my-day-speech";
import { planSettings, settingsAsk } from "@/server/care/settings-speech";
import { AGE_QUESTION, declinedFields, planProfile, PROFILE_FIELDS, type ProfilePlan } from "./onboarding";
import { hasActiveConsent } from "@/server/consent";
import { MEDICINE_PENDING, planMedicineAnswer, planMedicineDraft } from "@/server/care/spoken-medicine";
import { answerTo, isCareRecord, looksLikeShareRequest, planSharingAnswer, planSharingRequest, SHARE_PENDING, shouldAskShare, soundsLikeRefusal, withShareAsk } from "@/server/care/spoken-consent";
import { inVoice, inVoiceByScript } from "./voice-grammar";
import { sceneForTurn, type Scene } from "@/lib/scene";
import { visualsForTurn, type VisualId } from "@/lib/visuals";
import { GENTLE_PACE, soundsLow } from "./situation";
import { detectSessionControl, GOODBYE, NOTHING_TO_REPEAT, type SessionControl } from "./session-control";
import { isMemoryCorrection, isMemoryRequest, mayBeMemoryCorrection, listMemories, memoryConsentActive, memoryPromptLines, planMemoryConfirmation, planMemoryRequest } from "@/server/care/memory";
import { expireOpenPending, getOpenPending, loadCareContext, planCare, planConfirmation, planWellness, type CareOutcome, type CarePlan } from "@/server/care/service";
import { dispatchDue, raiseAlert, type Raised } from "@/server/alerts/service";
import { telephonyFromEnv } from "@/server/alerts/telephony";
import { detectAmbiguousDistress, detectSuspectedUrgent, detectUrgent, isUrgentReplyText, urgentQuestion, urgentQuestionNo, urgentReply, type UrgentResult } from "./urgent";
import { readStoredClip } from "./voice-cache";
import { overusedWords, recentOpeners } from "./habits";
import { appControlReply, detectAppControl, type AppControl } from "./app-control";
import { naturalTelugu } from "./telugu-style";

export type { VoiceProviders };

// Enough for a natural back-and-forth, but only the current conversation: after 3 quiet hours earlier chat is not carried over.
const HISTORY_TURNS = 12;
const HISTORY_WINDOW_MS = 3 * 3_600_000;
const EARLIER_TURNS = 80;
// "Do you remember my name", in the ways people say it (Telugu, Hindi, English, romanized).
export const ASKS_NAME = /\b(my name|who am i|naa peru|na peru|mera naam|meri pehchaan)\b|నా పేరు|నేను ఎవరు|మీకు గుర్తు|నీకు గుర్తు|मेरा नाम|मैं कौन/iu;
// Scripts of languages this app does not speak (Kannada, Tamil, Malayalam, Bengali and so on): a sign that speech-to-text misheard.
const OTHER_SCRIPT = /[\u0980-\u0BFF\u0C80-\u0D7F]/;
const SAY_AGAIN: Record<VoiceLanguage, string> = {
  "te-IN": "సారీ అండి, సరిగ్గా అర్థం కాలేదు. ఇంకోసారి చెప్తారా?",
  "hi-IN": "माफ़ कीजिए जी, ठीक से समझ नहीं आया। एक बार फिर बताएँगे?",
  "en-IN": "Sorry, I didn't follow that. Could you say it again?",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// urgentSttPerHour: when the normal limit is used up, this many spoken messages per household per hour are still
// transcribed, only to check whether they are an emergency (no conversation model is called for them).
export type TurnLimits = { perHouseholdPerHour: number; globalPerDay: number; urgentSttPerHour?: number };
export const DEFAULT_LIMITS: TurnLimits = {
  perHouseholdPerHour: 60,
  globalPerDay: Number(process.env.DAILY_VOICE_TURN_CAP) > 0 ? Number(process.env.DAILY_VOICE_TURN_CAP) : 500,
};

export type Latency = { stt?: number; /** VOICE_STREAMING: ms from the start of the turn to the first sentence being cleared for early speech. */ earlyMs?: number; llm?: number; llmCalls?: number; llmMaxMs?: number; /** Each model call in order (the first four). */ llm1Ms?: number; llm2Ms?: number; llm3Ms?: number; llm4Ms?: number; prepMs?: number; /** After the last model call until the database write starts: checks on the reply. */ checkMs?: number; /** The database write. */ dbMs?: number; totalMs?: number };
export type TurnResult =
  | { status: "ok"; /** A screen change or theme the browser performs for a spoken command ("open My Day", "dark mode"). */ ui?: AppControl | null; turnId: string; transcript: string; language: VoiceLanguage; replyLanguage: VoiceLanguage; reply: string; mode: Mode; emotion: Emotion; guidance: "fixed" | null; care: CareOutcome | null; /** Spoken control of the conversation: the client ends the session, or replays the previous reply. Never set for an emergency. */ control?: SessionControl | null; /** Set when this message raised an emergency alert. Says an alert was RAISED, never that anyone was reached. */ alert?: { alertId: string; familyAlerted: boolean; duplicate: boolean } | null; scene?: Scene; /** One or two generic illustration ids for what was just talked about (never words). */ visuals?: VisualId[]; replayed: boolean; latencyMs: Latency }
  | { status: "no_speech"; language: VoiceLanguage; message: string };

// Fixed text, not model output: used when nothing intelligible was heard.
const NO_SPEECH: Record<VoiceLanguage, string> = {
  "te-IN": "నాకు వినిపించలేదు. దయచేసి మళ్ళీ చెప్పండి.",
  "hi-IN": "मैं सुन नहीं पाई। कृपया दोबारा बोलिए।",
  "en-IN": "I couldn't hear you. Please try again.",
};

async function findReplay(elderId: string, idempotencyKey: string) {
  const rows = await getDb()
    .select()
    .from(schema.conversationTurns)
    .where(and(eq(schema.conversationTurns.elderId, elderId), eq(schema.conversationTurns.idempotencyKey, idempotencyKey)));
  const elderTurn = rows.find((r) => r.role === "elder");
  const assistantTurn = rows.find((r) => r.role === "assistant");
  if (!elderTurn || !assistantTurn) return null;
  return {
    status: "ok" as const,
    turnId: assistantTurn.id,
    transcript: elderTurn.text,
    language: resolveLanguage(elderTurn.language, "en-IN"),
    replyLanguage: resolveLanguage(assistantTurn.language, "en-IN"),
    reply: assistantTurn.text,
    mode: (assistantTurn.mode ?? "continue") as Mode,
    emotion: (assistantTurn.emotion ?? "neutral") as Emotion,
    guidance: isUrgentReplyText(assistantTurn.text) ? ("fixed" as const) : null,
    control: null,
    care: null, // the outcome of a care step is not replayed; the records themselves are in the database
    replayed: true,
    latencyMs: (assistantTurn.latencyMs ?? {}) as Latency,
  };
}

/** What the elder said earlier in this conversation, older than the recent turns: session working memory (names, family, plans they stated). Read from the conversation itself, never stored as a memory, gone after the same quiet period as the history. */
async function loadEarlierSaid(elderId: string): Promise<string[]> {
  const rows = await getDb()
    .select({ role: schema.conversationTurns.role, text: schema.conversationTurns.text })
    .from(schema.conversationTurns)
    .where(and(eq(schema.conversationTurns.elderId, elderId), gt(schema.conversationTurns.createdAt, new Date(Date.now() - HISTORY_WINDOW_MS))))
    .orderBy(desc(schema.conversationTurns.createdAt))
    .offset(HISTORY_TURNS)
    .limit(EARLIER_TURNS);
  return rows.reverse().filter((r) => r.role === "elder").map((r) => r.text.slice(0, 200));
}

async function loadHistory(elderId: string): Promise<ChatMessage[]> {
  const rows = await getDb()
    .select({ role: schema.conversationTurns.role, text: schema.conversationTurns.text })
    .from(schema.conversationTurns)
    .where(and(eq(schema.conversationTurns.elderId, elderId), gt(schema.conversationTurns.createdAt, new Date(Date.now() - HISTORY_WINDOW_MS))))
    .orderBy(desc(schema.conversationTurns.createdAt))
    .limit(HISTORY_TURNS);
  const messages = rows.reverse().map((r): ChatMessage => ({ role: r.role === "elder" ? "user" : "assistant", content: r.text }));
  // The Messages API needs the conversation to start with a user message.
  while (messages.length && messages[0].role === "assistant") messages.shift();
  return messages;
}

/**
 * One spoken (or typed) exchange: speech-to-text → conversation model → stored turns.
 * Explicit urgent symptoms short-circuit to fixed 112 guidance (see urgent.ts): no model call, and typed urgent
 * messages are not blocked by rate limits.
 * Nothing is written unless every provider call succeeded, so a failed attempt can be retried with the same key.
 * Phase 2 has no care tools: this path can talk, but it cannot create medicine, wellness or alert records.
 */
export async function runVoiceTurn(args: {
  actor: SessionUser;
  providers: VoiceProviders;
  /** `spoken`: the text is a speech-to-text transcript from a streaming client, so it gets the same checks as audio. */
  input: { wav: Uint8Array } | { text: string; spoken?: boolean };
  idempotencyKey: string;
  signal?: AbortSignal;
  limits?: TurnLimits;
  /** The previous reply was talked over or never played: a "yes" now must not authorise the question in it. */
  unheard?: boolean;
  /** For tests: the instant the turn happens. */
  now?: Date;
  /** Filled in as the turn runs, so a timeout can say which stage it was in. */
  progress?: { stage?: string };
  /** Speculative preparation (VOICE_STREAMING): everything up to the commit runs early; nothing is stored until this resolves. A rejection abandons the turn with nothing written. */
  beforeCommit?: () => Promise<void>;
  /** VOICE_STREAMING: called once, as soon as the first sentence of an ORDINARY reply is complete and has passed the reply checks. The finished turn is still validated and stored as before. */
  onEarlySentence?: (sentence: string, info: { language: VoiceLanguage; emotion: Emotion }) => void;
}): Promise<TurnResult> {
  const { providers, input, idempotencyKey, signal, limits = DEFAULT_LIMITS } = args;
  const actor = requireRole(args.actor, "elder");

  const replay = await findReplay(actor.userId, idempotencyKey);
  if (replay) return replay;

  // Typed text can be checked now, so an urgent typed message never waits behind (or is blocked by) a rate limit.
  // A spoken one is only known after speech-to-text. If the normal limit is used up, a small separate emergency
  // allowance still lets it be heard; it is answered only if it turns out to be an emergency.
  const tooMany = () => new AppError(429, "rate_limited", "The voice usage limit is reached; it may not reset until tomorrow. If this is an emergency, press the red Call 112 button.");
  let urgent: UrgentResult = "text" in input ? detectUrgent(input.text) : { urgent: false };
  let limited = false;
  let suspected = false; // the words were unclear but could be an emergency: same guidance and alert, labelled uncertain
  const checkSuspected = (text: string) => {
    const maybe = urgent.urgent ? null : detectSuspectedUrgent(text);
    if (maybe?.suspected) {
      urgent = { urgent: true, kind: maybe.kind };
      suspected = true;
    }
  };
  if ("text" in input && input.spoken) checkSuspected(input.text);
  if (!urgent.urgent) {
    const hourly = await consumeRateLimit(`voice:${actor.householdId}`, limits.perHouseholdPerHour, 3600);
    const daily = await consumeRateLimit("voice:global", limits.globalPerDay, 86_400);
    limited = !hourly.allowed || !daily.allowed;
    if (limited) {
      if ("text" in input) throw tooMany();
      const allowance = await consumeRateLimit(`voice-urgent:${actor.householdId}`, limits.urgentSttPerHour ?? 10, 3600);
      if (!allowance.allowed) throw tooMany();
    }
  }

  const db = getDb();
  const elder = await db.query.users.findFirst({ where: (u, { eq }) => eq(u.id, actor.userId) });
  if (!elder) throw new AppError(401, "unauthenticated", "Please pair this device first.");

  const startedAt = new Date();
  // Every model call of this turn is timed here, so the sum cannot miss one (the language retry once did) and the slowest one is visible.
  const turnStart = performance.now();
  const latency: Latency = {};
  const calls: number[] = [];
  let lastCallEnd = 0;
  const timedCall = async <T,>(run: () => Promise<T>): Promise<T> => { const t = performance.now(); if (!calls.length) latency.prepMs = Math.round(t - turnStart - (latency.stt ?? 0)); try { return await run(); } finally { lastCallEnd = performance.now(); calls.push(Math.round(lastCallEnd - t)); } };
  const chat: ChatProvider = { reply: (a) => timedCall(() => providers.chat.reply(a)) };
  // Numbers only. stt and llm keep their meaning; llmCalls/llmMaxMs show a chain of calls; prepMs is the time before the first model call; totalMs is the whole turn on the server.
  const finishLatency = (): Latency => (calls.length ? { ...latency, llm: calls.reduce((a, b) => a + b, 0), llmCalls: calls.length, llmMaxMs: Math.max(...calls), ...Object.fromEntries(calls.slice(0, 4).map((ms, i) => [`llm${i + 1}Ms`, ms])), totalMs: Math.round(performance.now() - turnStart) } : { ...latency, totalMs: Math.round(performance.now() - turnStart) });
  let transcript: string;
  // null = the language could not be detected (typed Latin text): never guess the household language for it.
  let heardLanguage: VoiceLanguage | null;
  if ("wav" in input) {
    const t0 = performance.now();
    // A stalled speech-to-text request must not eat the whole spoken-turn limit: after 6 s it is abandoned and asked once more (nothing is stored until the end, so this is safe).
    const sttOnce = (limit: number) => providers.stt.transcribe(input.wav, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(limit)]) : AbortSignal.timeout(limit), language: elder.onboardedAt ? elder.preferredLanguage : undefined });
    args.progress && (args.progress.stage = "stt");
    const heard = await sttOnce(6000).catch((err) => {
      if (signal?.aborted) throw err;
      log.warn("voice.stt_retry", { kind: (err as { kind?: string }).kind ?? "error" });
      return sttOnce(6000);
    });
    latency.stt = Math.round(performance.now() - t0);
    transcript = heard.text.trim();
    heardLanguage = resolveLanguage(heard.languageCode, elder.preferredLanguage);
    urgent = detectUrgent(transcript);
    checkSuspected(transcript);
    if (limited && !urgent.urgent) throw tooMany(); // heard it, it is not an emergency, and the limit is used up
  } else {
    transcript = input.text.trim();
    heardLanguage = input.spoken ? resolveLanguage(languageFromText(transcript), elder.preferredLanguage) : languageFromText(transcript);
  }
  // The conversation keeps the language the elder chose. One utterance's detected language (a name, a medicine, a borrowed word) never switches it.
  // Someone who has never chosen a language is answered in what they just spoke; once chosen, the chosen language holds.
  const chosenYet = Boolean(elder.onboardedAt || elder.voiceOnboarding);
  const explicitLanguage = settingsAsk(transcript)?.language ?? null;
  const language: VoiceLanguage | null = chosenYet || explicitLanguage ? conversationLanguage({ chosen: elder.preferredLanguage, detected: heardLanguage, explicit: explicitLanguage }) : heardLanguage;
  if (!transcript) {
    const fallback = language ?? resolveLanguage(null, elder.preferredLanguage);
    return { status: "no_speech", language: fallback, message: inVoice(NO_SPEECH[fallback], fallback, elder.companionVoice === "male" ? "male" : "female") };
  }

  let reply: string;
  let mode: Mode = "continue";
  let emotion: Emotion = "warm";
  let carePlan: CarePlan | null = null;
  let dayPlan: CarePlan | null = null; // My Day answer from stored records; null when there is nothing stored to say (the model then answers from this conversation)
  let voicePref: "female" | "male" = "female";
  const now = args.now ?? new Date();
  const pending = await getOpenPending(db, actor.userId, now);
  let confirmed = false;
  let profilePlan: ProfilePlan | null = null;
  let control: SessionControl | null = null;
  let uiControl: AppControl | null = null;
  // AVoiceAway asked "do you need urgent help?" after a bare "help me": a plain yes is an explicit request, a plain no closes the question.
  const emergencyAnswer = pending?.kind === "emergency_check" ? detectConfirmation(transcript) : null;
  if (emergencyAnswer === "yes" && !urgent.urgent) urgent = { urgent: true, kind: "help_request" };
  if (urgent.urgent) {
    reply = urgentReply(language);
    mode = "comfort";
    emotion = "calm";
  } else {
    // Independent reads, none of them inside the write transaction: fetched together (same rows as before, only the waiting overlaps).
    const [household, persona, [lastSaid], meds] = await Promise.all([
      db.query.households.findFirst({ where: (h, { eq }) => eq(h.id, actor.householdId) }),
      getPersona(actor.userId),
      db.select({ text: schema.conversationTurns.text }).from(schema.conversationTurns).where(and(eq(schema.conversationTurns.elderId, actor.userId), eq(schema.conversationTurns.role, "assistant"))).orderBy(desc(schema.conversationTurns.createdAt)).limit(1),
      loadMedications(db, actor.householdId, actor.userId),
    ]);
    // Language of the fixed care sentences: the detected language, else romanized Telugu or Hindi typed in Latin letters, else English.
    const careLanguage: VoiceLanguage = language ?? languageFromRomanized(transcript) ?? "en-IN";
    voicePref = persona.voice;
    const careCtx = { address: addressWord(persona.address), db, householdId: actor.householdId, elderId: actor.userId, timeZone: household?.timezone ?? "Asia/Kolkata", now, language: careLanguage, transcript };
    const answer = !pending ? null : pending.kind === "memory" ? answerTo("memory", transcript) : pending.kind === SHARE_PENDING ? answerTo("share", transcript) : detectConfirmation(transcript);
    const sharingCtx = { actor, language: careLanguage, now };
    const dayAsk = myDayAsk(transcript);
    if (dayAsk && !dayAsk.overview) dayPlan = await planMyDaySpeech(actor, dayAsk, careLanguage, now);
    // lastSaid (read above) is the previous thing AVoiceAway said: what a short "no" is a no to.
    const profileArgs = { actor, transcript, lastAsked: pending ? "" : (lastSaid?.text ?? ""), stored: elder.voiceOnboarding, hasName: Boolean(elder.preferredName) };
    // Works without the model too: a refusal of an optional question is remembered whatever happens next.
    profilePlan = planProfile({ ...profileArgs, proposal: null });
    // "Goodbye" or "say that again": whole short utterances only, never while a plain yes/no answer is awaited.
    control = !pending || !answer ? detectSessionControl(transcript) : null;
    const named = mentionsMedication(meds, transcript);
    const askAgain: CarePlan = { reply: { text: lastSaid?.text ?? SAY_AGAIN[careLanguage], mode: "ask", emotion: "warm" }, outcome: { kind: "clarify", detail: { reason: "unheard_question" } } };
    const needsHearing = pending?.kind === "medication_report" || pending?.kind === "memory" || pending?.kind === SHARE_PENDING || pending?.kind === MEDICINE_PENDING;
    if (OTHER_SCRIPT.test(transcript)) {
      // Not trustworthy words: nothing is read as a name, a medicine, consent or a record.
      control = null;
      profilePlan = null;
      carePlan = { reply: { text: SAY_AGAIN[careLanguage], mode: "ask", emotion: "soft" }, outcome: { kind: "clarify", detail: { reason: "unclear_script" } } };
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (control === "pause") {
      // "Wait": nothing more is said, and whatever was asked stays open.
      confirmed = true;
      profilePlan = null;
      carePlan = { outcome: { kind: "ignored", detail: { reason: "pause" } } };
      reply = lastSaid?.text ?? SAY_AGAIN[careLanguage]; // stored, not spoken; never empty
      mode = "listen";
    } else if (args.unheard && needsHearing && answer === "yes") {
      confirmed = true;
      carePlan = askAgain;
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (control === "end") {
      carePlan = { reply: { text: GOODBYE[careLanguage], mode: "continue", emotion: "warm" }, outcome: { kind: "ignored", detail: { reason: "session_end" } } };
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (control === "repeat") {
      confirmed = true; // hearing the question again leaves it open
      const [last] = await db.select({ text: schema.conversationTurns.text }).from(schema.conversationTurns).where(and(eq(schema.conversationTurns.elderId, actor.userId), eq(schema.conversationTurns.role, "assistant"))).orderBy(desc(schema.conversationTurns.createdAt)).limit(1);
      if (!last) control = null;
      carePlan = { reply: { text: last?.text ?? NOTHING_TO_REPEAT[careLanguage], mode: "continue", emotion: "warm" }, outcome: { kind: "ignored", detail: { reason: "repeat" } } };
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (pending && answer && pending.kind === "medication_report") {
      // A plain yes or no to the question just asked: handled from the stored proposal, with no model call.
      confirmed = true;
      carePlan = await planConfirmation(careCtx, pending, answer);
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (pending && answer && pending.kind === "memory") {
      // A plain yes or no to "shall I remember / forget ...?": handled from the stored proposal, no model call.
      confirmed = true;
      carePlan = await planMemoryConfirmation(careCtx, pending, answer);
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (pending && answer && pending.kind === SHARE_PENDING) {
      confirmed = true;
      carePlan = planSharingAnswer(sharingCtx, pending, answer)!;
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (pending && answer && pending.kind === MEDICINE_PENDING) {
      confirmed = true;
      carePlan = planMedicineAnswer(sharingCtx, pending, answer);
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (emergencyAnswer === "no") {
      carePlan = { reply: { text: urgentQuestionNo(careLanguage), mode: "comfort", emotion: "calm" }, outcome: { kind: "ignored", detail: { reason: "emergency_check_declined" } } };
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (detectAmbiguousDistress(transcript)) {
      // "Help me" alone could mean anything. Ask once; an alert is raised only on a plain yes. Fixed text, no model.
      carePlan = {
        reply: { text: urgentQuestion(careLanguage), mode: "ask", emotion: "calm" },
        outcome: { kind: "clarify", detail: { reason: "emergency_check" } },
        apply: async (tx) => {
          await expireOpenPending(tx, actor.userId);
          await tx.insert(schema.pendingCareActions).values({ householdId: actor.householdId, elderId: actor.userId, kind: "emergency_check", payload: {}, expiresAt: new Date(now.getTime() + 5 * 60_000) });
        },
      };
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (dayAsk?.overview && !isMedicationAdviceRequest(transcript, named)) {
      // "Show my day", in any wording: the My Day screen opens with fixed words. Never the medicine list, and an open question does not block it (it just closes unanswered, nothing is recorded).
      uiControl = { kind: "navigate", to: "day" };
      dayPlan = null;
      carePlan = { reply: { text: appControlReply(uiControl, careLanguage), mode: "continue", emotion: "warm" }, outcome: { kind: "ignored", detail: { reason: "app_control", what: "day" } } };
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (!pending && (uiControl = detectAppControl(transcript))) {
      // "Open My Day", "go back", "dark mode", "what can you do": a bounded command, fixed words, only the screen changes. Ordinary sentences never reach this.
      carePlan = { reply: { text: appControlReply(uiControl, careLanguage), mode: "continue", emotion: "warm" }, outcome: { kind: "ignored", detail: { reason: "app_control", what: uiControl.kind } } };
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (settingsAsk(transcript)) {
      // "Speak in Hindi", "use a man's voice", "speak slower": changes how AVoiceAway sounds, applied at once, no model call.
      carePlan = planSettings(settingsAsk(transcript)!, actor.userId, careLanguage);
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if ((isMemoryRequest(transcript) || (mayBeMemoryCorrection(transcript) && isMemoryCorrection(transcript, await listMemories(db, actor.userId)))) && pending?.kind !== SHARE_PENDING) {
      // Remember, list or forget what the elder chose to share: closed list, health refused, every change waits for a yes.
      carePlan = await planMemoryRequest(careCtx, transcript, chat, signal);
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (isMedicationAdviceRequest(transcript, named)) {
      // Whether to take, skip or change a medicine is never AVoiceAway's to say: fixed answer, no model call.
      carePlan = { reply: { text: noMedicineAdvice(careLanguage), mode: "continue", emotion: "soft" }, outcome: { kind: "advice_declined" } };
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else if (dayPlan) {
      // "What medicines do I have today", "who is coming": answered from the My Day records with fixed sentences, no model call.
      carePlan = dayPlan;
      ({ text: reply, mode, emotion } = carePlan.reply!);
    } else {
    const [history, care, memory, toKnow, earlierSaid] = await Promise.all([loadHistory(actor.userId), loadCareContext(db, careCtx), memoryPromptLines(db, actor.userId), missingToKnow(db, actor.userId), loadEarlierSaid(actor.userId)]);
    const declined = declinedFields(elder.voiceOnboarding);
    const known = { name: elder.preferredName, age: elder.ageYears };
    const promptArgs = {
      elderName: elder.preferredName ?? elder.displayName,
      language,
      firstTurn: history.length === 0,
      care,
      persona,
      memory,
      earlierSaid,
      recallName: ASKS_NAME.test(transcript),
      profile: { unknown: PROFILE_FIELDS.filter((f) => !known[f] && !declined.includes(f)), declined },
      pendingQuestion: pending?.kind === "memory" || pending?.kind === SHARE_PENDING ? lastSaid?.text : undefined,
      // The conversation's own habits are shown to the model, so repetition is corrected where it starts rather than hidden afterwards.
      overused: [...new Set([...overusedWords(history), ...recentOpeners(history)])],
      lastAsked: endedWithQuestion([...history].reverse().find((m) => m.role === "assistant")?.content),
    };
    args.progress && (args.progress.stage = "llm");
    const raw = await chat.reply({
      system: buildSystemPrompt({ ...promptArgs, gentle: soundsLow(transcript), getToKnow: toKnow }),
      messages: [...history, { role: "user", content: `${transcript}

${replyDirective(language)}` }],
      signal,
    });
    // Not run beside the reply on purpose: most replies already carry the wellness note, so a parallel call would be wasted on most turns and
    // would spend the free tier's 15 requests a minute (tests/integration/mixed-report.test.ts: "costs no extra model call"). The follow-up stays sequential.
    const lastReply = [...history].reverse().find((m) => m.role === "assistant");
    let parsed = parseStructuredReply(raw);
    if (language && chosenYet && !replyMatchesLanguage(parsed.text, language)) {
      // The model drifted into another language: ask once more, firmly. If it still drifts, a fixed sentence in the right language is spoken instead.
      const target = language === "en-IN" ? "English" : language === "te-IN" ? "Telugu script" : "Devanagari script";
      const again = await chat.reply({
        system: buildSystemPrompt(promptArgs),
        messages: [...history, { role: "user", content: `${transcript}\n\n${replyDirective(language)} Your previous answer was in the wrong language. Write only in ${target}.` }],
        signal,
      });
      parsed = parseStructuredReply(again);
      if (!replyMatchesLanguage(parsed.text, language)) parsed = { mode: "continue", emotion: "warm", text: NO_SPEECH[language] };
    }
    // The model only PROPOSES a care action. Code validates it, and a medicine report waits for the person's yes.
    let gated = gateCare(transcript, parseCare(parsed.care));
    let wellnessNotes: CareIntent[] = [];
    let wellnessCheckFailed = false; // the wellness follow-up could not be answered: the person is told nothing was noted
    let checkFailed = false; // the narrow follow-up could not be answered (provider trouble)
    if (gated.care?.action === "report_wellness" && !QUESTION.test(transcript) && wellnessKindCount(transcript) >= 2) {
      // The reply carried one note but the words suggest more (for example a meal and a pain): ask the narrow question and keep all of them.
      const more = await extractWellnessNotes(chat, transcript, signal).catch(() => ((wellnessCheckFailed = true), []));
      wellnessNotes = [gated.care, ...more];
      gated = { care: null };
    }
    if (!gated.care && !gated.clarifyStatus && wellnessNotes.length === 0) {
      const asked = inferQuery(transcript, named); // a question about a medicine is always answered from the records
      const statement = !QUESTION.test(transcript) && !NOT_A_REPORT.test(transcript);
      if (asked) gated = { care: asked };
      else if ((named || mentionsMedicineWord(transcript)) && statement) {
        // They named a medicine but the reply carried no proposal: one narrow follow-up question to the model. Failure just means no proposal.
        const extra = await extractMedicationReport(chat, transcript, meds, signal, lastReply?.content).catch(() => ((checkFailed = true), null));
        gated = gateCare(transcript, extra);
      } else if (statement && looksLikeWellnessNote(transcript)) {
        // Symptoms, meals, sleep, activity, mood: the same idea, asked only when the words suggest a note.
        wellnessNotes = await extractWellnessNotes(chat, transcript, signal).catch(() => ((wellnessCheckFailed = true), []));
      }
    }
    carePlan = gated.care || gated.clarifyStatus ? await planCare(careCtx, gated.care, gated.clarifyStatus) : null;
    if (!carePlan && wellnessNotes.length) carePlan = await planWellness(careCtx, wellnessNotes);
    // One sentence can hold BOTH a medicine report and a feeling ("I took my BP tablet but I feel tired"). The model tends to
    // propose only one, so the other is checked with a narrow question; both are kept, and the medicine still waits for a yes.
    const oneStatement = !QUESTION.test(transcript) && !NOT_A_REPORT.test(transcript);
    if (oneStatement && carePlan && (carePlan.outcome.kind === "noted" || carePlan.outcome.kind === "confirmation_needed")) {
      try {
        let medPlan: CarePlan | null = null;
        let wellPlan: CarePlan | null = null;
        if (carePlan.outcome.kind === "noted" && (named || mentionsMedicineWord(transcript))) {
          const med = gateCare(transcript, await extractMedicationReport(chat, transcript, meds, signal, lastReply?.content));
          if (med.care) medPlan = await planCare(careCtx, med.care);
          wellPlan = carePlan;
        } else if (carePlan.outcome.kind === "confirmation_needed" && looksLikeWellnessNote(transcript)) {
          wellPlan = await planWellness(careCtx, await extractWellnessNotes(chat, transcript, signal));
          medPlan = carePlan;
        }
        if (medPlan?.outcome.kind === "confirmation_needed" && medPlan.reply && wellPlan?.outcome.kind === "noted") {
          const [m, wl] = [medPlan, wellPlan];
          carePlan = {
            reply: { ...m.reply!, text: wl.appendNote ? `${m.reply!.text} ${phrases.alsoNoted(careCtx.language)}` : m.reply!.text },
            outcome: { kind: "confirmation_needed", detail: { ...m.outcome.detail, alsoNoted: wl.outcome.detail?.kinds } },
            apply: async (tx, c) => {
              await wl.apply?.(tx, c);
              await m.apply?.(tx, c);
            },
          };
        }
      } catch {
        /* the narrow check failed (provider trouble): keep the single plan we already have; nothing extra is written */
      }
    }
    // They named a medicine but we could not tell what they meant: the model's words must not stand in for a record, so ask plainly.
    if (!carePlan && checkFailed) carePlan = { reply: { text: phrases.clarifyStatus(careCtx.language), mode: "ask", emotion: "warm" }, outcome: { kind: "clarify", detail: { reason: "care_check_failed" } } };
    profilePlan = planProfile({ ...profileArgs, proposal: parsed.profile });
    // An answer or a sharing request the model recognised. Code still decides: its "yes" never grants sharing or records a medicine.
    const said = parsed.confirm === "yes" || parsed.confirm === "no" ? parsed.confirm : null;
    let asked: CarePlan | null = null;
    const draft = parsed.new_medicine ? planMedicineDraft(sharingCtx, transcript, parsed.new_medicine, meds) : null;
    if (args.unheard && said === "yes" && (pending?.kind === "memory" || pending?.kind === SHARE_PENDING)) {
      confirmed = true;
      asked = askAgain;
    } else if (pending?.kind === "memory" && said) {
      confirmed = true;
      asked = await planMemoryConfirmation(careCtx, pending, said === "yes" && soundsLikeRefusal(transcript) ? "no" : said);
    } else if (pending?.kind === SHARE_PENDING && said) {
      asked = planSharingAnswer(sharingCtx, pending, said === "no" ? "no" : "unclear");
      confirmed = Boolean(asked);
    } else if ((parsed.sharing === "start" && (looksLikeShareRequest(transcript) || !(await hasActiveConsent(actor.householdId)))) || parsed.sharing === "stop" || (!pending && looksLikeShareRequest(transcript) && !(await hasActiveConsent(actor.householdId)))) {
      asked = planSharingRequest(sharingCtx, parsed.sharing === "stop" ? "stop" : "start", await hasActiveConsent(actor.householdId));
      confirmed = asked.outcome.kind === "confirmation_needed";
    } else if (draft) {
      asked = draft;
      confirmed = true;
    }
    if (asked) {
      const noted = carePlan?.outcome.kind === "noted" ? carePlan.apply : undefined;
      const then = asked.apply;
      carePlan = noted ? { ...asked, apply: async (tx, c) => (await noted(tx, c), await then?.(tx, c)) } : asked;
    }
    if (carePlan?.reply) {
      ({ text: reply, mode, emotion } = carePlan.reply);
    } else {
      ({ mode, emotion, text: reply } = shapeReply(parsed, endedWithQuestion(lastReply?.content)));
      if (givesMedicationDirective(reply)) {
        // Whatever the model meant, a medicine instruction is never spoken.
        reply = noMedicineAdvice(careLanguage);
        mode = "continue";
        emotion = "soft";
        carePlan = { outcome: { kind: "advice_declined" } };
      } else if (givesDiagnosis(reply, transcript)) {
        // A named illness or a cause the model could not know: never spoken (v6; found by the conversation audit, S10).
        reply = noDiagnosis(careLanguage);
        mode = "ask";
        emotion = "soft";
        carePlan = { outcome: { kind: "advice_declined" } };
      } else {
        // Only the system may say something was noted or saved, and only after it was. Drop any such claim the model made.
        reply = naturalTelugu(removeSaveClaims(reply, careLanguage).text);
        if (carePlan?.appendNote) reply = `${reply} ${carePlan.appendNote}`;
        // Never leave the person believing something was saved when the check that would have saved it failed.
        else if (wellnessCheckFailed && !carePlan) reply = `${reply} ${phrases.couldNotNote(careLanguage)}`;
      }
    }
    }
  }
  // A record was just saved while family sharing is off: the question follows it, so family sees it once the elder says yes.
  // The same question ends the profile moment: the turn that settles both name and age (each given or skipped), so it never cuts into the age question.
  const f = profilePlan?.fields;
  const skipped = declinedFields((f?.voiceOnboarding ?? elder.voiceOnboarding) as unknown);
  const profileSettled = Boolean(f && Object.keys(f).length && (f.preferredName ?? elder.preferredName ?? skipped.includes("name")) && (f.ageYears ?? elder.ageYears ?? skipped.includes("age")));
  // The name was just saved and the age is neither known nor declined: ask it now (fixed words), so the order is name, age, then the sharing question.
  if (!carePlan && !urgent.urgent && f?.preferredName && !(f.ageYears ?? elder.ageYears) && !skipped.includes("age")) {
    reply = AGE_QUESTION[language ?? languageFromRomanized(transcript) ?? "en-IN"];
    mode = "ask";
    emotion = "warm";
  }
  if (!carePlan && profileSettled && !urgent.urgent && (await shouldAskShare(actor, now))) carePlan = { outcome: { kind: "answered", detail: { sharing: "ask", when: "profile" } } };
  if (!urgent.urgent && (isCareRecord(carePlan) || carePlan?.outcome.detail?.when === "profile") && (await shouldAskShare(actor, now))) {
    const before = carePlan!;
    carePlan = withShareAsk({ actor, language: language ?? languageFromRomanized(transcript) ?? "en-IN", now }, before);
    if (carePlan.reply) ({ text: reply, mode, emotion } = carePlan.reply);
    else reply = `${reply} ${carePlan.appendNote!.slice((before.appendNote ?? "").length).trim()}`;
  }
  // The spoken language follows the reply's own script, not the input's: an English question may get a Telugu answer.
  // Hindi and Telugu mark the speaker's gender: the words follow the voice the elder chose.
  // A voice just chosen (spoken setting or setup) applies to the very sentence that confirms it.
  const chosen = carePlan?.outcome.detail?.voice;
  reply = inVoiceByScript(reply, chosen === "male" || chosen === "female" ? chosen : voicePref);
  const replyLanguage = languageFromScript(reply) ?? "en-IN";
  // The picture on the elder's screen follows what actually happened this turn (never a timer).
  const detail = carePlan?.outcome.detail;
  const scene = sceneForTurn({
    emergency: urgent.urgent || detail?.reason === "emergency_check",
    onboarding: null,
    myDay: carePlan === dayPlan && dayPlan !== null,
    low: soundsLow(transcript),
  });
  const visuals = visualsForTurn({ transcript, scene, emergency: urgent.urgent || detail?.reason === "emergency_check" });

  // The time limit may have run out while a model call's failure was swallowed above: nothing is written and nothing is confirmed after it.
  signal?.throwIfAborted();
  // Prepared in advance while the person may still be about to speak: the commit waits for the confirmation that they did not.
  if (args.beforeCommit) {
    args.progress && (args.progress.stage = "await_commit");
    await args.beforeCommit();
    signal?.throwIfAborted();
  }
  const txStart = performance.now();
  if (lastCallEnd) latency.checkMs = Math.round(txStart - lastCallEnd);
  let raised: Raised | null = null;
  const stored = await db.transaction(async (tx) => {
    signal?.throwIfAborted();
    const [elderTurn] = await tx
      .insert(schema.conversationTurns)
      .values({ householdId: actor.householdId, elderId: actor.userId, role: "elder", text: transcript, language, idempotencyKey, createdAt: startedAt })
      .onConflictDoNothing()
      .returning({ id: schema.conversationTurns.id });
    if (!elderTurn) return null; // a concurrent request with the same key won
    const repliedAt = new Date(Math.max(Date.now(), startedAt.getTime() + 1));
    const [assistantTurn] = await tx
      .insert(schema.conversationTurns)
      .values({ householdId: actor.householdId, elderId: actor.userId, role: "assistant", text: reply, language: replyLanguage, mode, emotion, idempotencyKey, latencyMs: finishLatency(), createdAt: repliedAt })
      .returning({ id: schema.conversationTurns.id });
    // Ids and language only: the words themselves never go into the shared event feed.
    await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "voice.turn", payload: { turnId: assistantTurn.id, language: replyLanguage, scene, visuals, outcome: carePlan?.outcome.kind ?? null, what: typeof detail?.what === "string" ? detail.what : null, step: typeof detail?.step === "string" ? detail.step : null, next: typeof detail?.next === "string" ? detail.next : null, urgent: urgent.urgent } });
    if (urgent.urgent) {
      // Kind only: never the words. This is guidance shown to the person; it is not an alert and nobody was contacted.
      await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "voice.urgent_guidance", payload: { turnId: assistantTurn.id, kind: urgent.kind, ...(suspected ? { uncertain: true } : {}), language: replyLanguage } });
      // The spoken emergency also raises an alert for the family. It runs as a savepoint, so if it fails the guidance and the
      // stored turn are still saved: the person is never left without the 112 instruction because the alert could not be made.
      try {
        raised = await raiseAlert({ householdId: actor.householdId, elderId: actor.userId, source: "spoken", urgentKind: urgent.kind, uncertain: suspected, turnId: elderTurn.id, now, tx });
      } catch (err) {
        log.error("alert.raise_failed", { err });
      }
    }
    // Care writes happen in this same transaction, after the turn is stored: all of it succeeds or none of it does.
    // If the conversation moved on without answering a proposal, the proposal is closed: nothing was recorded.
    if (pending && !confirmed) await expireOpenPending(tx, actor.userId);
    signal?.throwIfAborted();
    await carePlan?.apply?.(tx, { turnId: elderTurn.id });
    await profilePlan?.(tx);
    return assistantTurn.id;
  });

  if (!stored) {
    const winner = await findReplay(actor.userId, idempotencyKey);
    if (winner) return winner;
    throw new AppError(409, "turn_in_progress", "This message is already being processed.");
  }
  latency.dbMs = Math.round(performance.now() - txStart);
  const alert = raised as Raised | null;
  // Start sending now rather than waiting for the next scheduled pass. A failure here changes nothing: the scheduler retries.
  if (alert && !alert.duplicate) runInBackground(dispatchDue(telephonyFromEnv()).catch((err) => log.error("alert.dispatch_failed", { err })));
  return { status: "ok", turnId: stored, transcript, language: language ?? "en-IN", replyLanguage, reply, mode, emotion, guidance: urgent.urgent ? "fixed" : null, control, ui: uiControl, care: carePlan?.outcome ?? null, scene, visuals, alert: alert ? { alertId: alert.alertId, familyAlerted: alert.familyAlerted, duplicate: alert.duplicate } : null, replayed: false, latencyMs: finishLatency() };
}

/** Only the elder who owns the turn can fetch it; anything else is "not found". */
async function loadReplyToSpeak(args: { actor: SessionUser; turnId: string }): Promise<{ text: string; language: VoiceLanguage; emotion: Emotion }> {
  const actor = requireRole(args.actor, "elder");
  const notFound = () => new AppError(404, "not_found", "Reply not found.");
  if (!UUID.test(args.turnId)) throw notFound();
  const [turn] = await getDb()
    .select()
    .from(schema.conversationTurns)
    .where(
      and(
        eq(schema.conversationTurns.id, args.turnId),
        eq(schema.conversationTurns.elderId, actor.userId),
        eq(schema.conversationTurns.householdId, actor.householdId),
        eq(schema.conversationTurns.role, "assistant"),
      ),
    )
    .limit(1);
  if (!turn) throw notFound();
  return { text: turn.text, language: resolveLanguage(turn.language, "en-IN"), emotion: (turn.emotion ?? "neutral") as Emotion };
}

// Audio already made for a reply, kept in memory for a few minutes. When the stream is cut or the browser asks again
// (a fallback download, "Play again"), the clip is served from here instead of being made, and charged for, a second time.
const CLIP_LIMIT = 40;
const clips = new Map<string, { audio: Uint8Array; contentType: string }>();
function remember(key: string, clip: { audio: Uint8Array; contentType: string }) {
  clips.delete(key);
  clips.set(key, clip);
  while (clips.size > CLIP_LIMIT) clips.delete(clips.keys().next().value!);
}

const paceFor = (pace: keyof typeof PACE_FACTOR, emotion: string) => {
  const f = (PACE_FACTOR[pace] ?? 1) * (emotion === "soft" || emotion === "calm" ? GENTLE_PACE : 1);
  return f === 1 ? undefined : f;
};

/** Kinds of everyday information the elder has not shared yet, so a relaxed conversation may ask about one. Only while memory consent is active. */
async function missingToKnow(db: ReturnType<typeof getDb>, elderId: string): Promise<string[]> {
  if (!(await memoryConsentActive(db, elderId))) return [];
  const have = new Set((await listMemories(db, elderId)).map((m) => m.kind));
  return ([["family", "their family or the people they love"], ["interest", "something they enjoy"], ["routine", "their usual day"]] as const).filter(([k]) => !have.has(k)).map(([, t]) => t);
}

/** Speaks a stored assistant reply as one whole audio file. */
export async function synthesizeTurn(args: { actor: SessionUser; tts: TtsProvider; turnId: string; signal?: AbortSignal }) {
  const { text, language, emotion } = await loadReplyToSpeak(args);
  // The whole-file fallback uses the same approved emergency recording as the stream, so it costs nothing either.
  const stored = await readStoredClip(text);
  if (stored) return stored;
  const { voice, pace } = await getPersona(args.actor.userId);
  const key = `${args.turnId}:${voice}:${pace}`;
  const hit = clips.get(key);
  if (hit) return hit;
  const whole = await args.tts.speak(text, language, { signal: args.signal, emotion, voice, pace: paceFor(pace, emotion) });
  remember(key, whole);
  return whole;
}

/**
 * Speaks a stored assistant reply as audio that starts playing while the rest is still being made (about 0.25 s to the
 * first audio, against 1 to 3 s for the whole clip). Providers that cannot stream fall back to the whole file.
 */
export async function synthesizeTurnStream(args: { actor: SessionUser; tts: TtsProvider; turnId: string; signal?: AbortSignal }): Promise<{ body: ReadableStream<Uint8Array>; contentType: string; prerecorded?: boolean }> {
  const { text, language, emotion } = await loadReplyToSpeak(args);
  // Fixed, human-approved emergency guidance can be played from a stored recording: it needs no key and no credits.
  // It is labelled as prerecorded to the caller; it is never passed off as a live reply.
  const clip = await readStoredClip(text);
  if (clip) return { body: new Response(clip.audio as BodyInit).body!, contentType: clip.contentType, prerecorded: true };
  const { voice, pace } = await getPersona(args.actor.userId);
  const key = `${args.turnId}:${voice}:${pace}`;
  const hit = clips.get(key);
  if (hit) return { body: new Response(hit.audio as BodyInit).body!, contentType: hit.contentType };
  if (!args.tts.stream) {
    const whole = await args.tts.speak(text, language, { signal: args.signal, emotion, voice, pace: paceFor(pace, emotion) });
    remember(key, whole);
    return { body: new Response(whole.audio as BodyInit).body!, contentType: whole.contentType };
  }
  const live = await args.tts.stream(text, language, { signal: args.signal, emotion, voice, pace: paceFor(pace, emotion) });
  // One copy goes to the listener, one is collected. Only a complete clip is kept, so a cut stream is never replayed as a short one.
  const [toListener, toCache] = live.body.tee();
  void (async () => {
    try {
      const parts: Uint8Array[] = [];
      for (const r = toCache.getReader(); ; ) {
        const { done, value } = await r.read();
        if (done) break;
        parts.push(value);
      }
      const audio = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      parts.reduce((at, p) => (audio.set(p, at), at + p.length), 0);
      if (audio.length > 0) remember(key, { audio, contentType: live.contentType });
    } catch {
      /* cut or cancelled: nothing is kept */
    }
  })();
  return { body: toListener, contentType: live.contentType };
}

/** VOICE_STREAMING: speaks a piece of a reply (the first sentence, or the rest) with the person's chosen voice and pace. No stored-reply lookup: the caller has already validated the words. */
export async function synthesizeTextStream(args: { actor: SessionUser; tts: TtsProvider; text: string; language: VoiceLanguage; emotion: Emotion; signal?: AbortSignal }) {
  const { voice, pace } = await getPersona(args.actor.userId);
  const opts = { signal: args.signal, emotion: args.emotion, voice, pace: paceFor(pace, args.emotion) };
  if (args.tts.stream) return args.tts.stream(args.text, args.language, opts);
  const whole = await args.tts.speak(args.text, args.language, opts);
  return { body: new Response(whole.audio as BodyInit).body!, contentType: whole.contentType };
}
