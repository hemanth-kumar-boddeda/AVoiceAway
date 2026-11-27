import { and, desc, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { requireRole, type SessionUser } from "@/server/auth/sessions";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { consumeRateLimit } from "@/server/rate-limit";
import type { ChatMessage, TtsProvider, VoiceProviders } from "@/server/providers/types";
import { languageFromScript, languageFromText, replyDirective, resolveLanguage, type VoiceLanguage } from "./language";
import { buildSystemPrompt } from "./prompt";
import { limitToOneQuestion } from "./reply-shape";
import { detectUrgent, urgentReply, type UrgentResult } from "./urgent";

export type { VoiceProviders };

// Enough for a natural back-and-forth, but only the current conversation: after 3 quiet hours earlier chat is not carried over.
const HISTORY_TURNS = 12;
const HISTORY_WINDOW_MS = 3 * 3_600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// urgentSttPerHour: when the normal limit is used up, this many spoken messages per household per hour are still
// transcribed, only to check whether they are an emergency (no conversation model is called for them).
export type TurnLimits = { perHouseholdPerHour: number; globalPerDay: number; urgentSttPerHour?: number };
export const DEFAULT_LIMITS: TurnLimits = {
  perHouseholdPerHour: 60,
  globalPerDay: Number(process.env.DAILY_VOICE_TURN_CAP) > 0 ? Number(process.env.DAILY_VOICE_TURN_CAP) : 500,
};

export type TurnResult =
  | { status: "ok"; turnId: string; transcript: string; language: VoiceLanguage; replyLanguage: VoiceLanguage; reply: string; replayed: boolean; latencyMs: { stt?: number; llm?: number } }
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
    replayed: true,
    latencyMs: (assistantTurn.latencyMs ?? {}) as { stt?: number; llm?: number },
  };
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
  input: { wav: Uint8Array } | { text: string };
  idempotencyKey: string;
  signal?: AbortSignal;
  limits?: TurnLimits;
}): Promise<TurnResult> {
  const { providers, input, idempotencyKey, signal, limits = DEFAULT_LIMITS } = args;
  const actor = requireRole(args.actor, "elder");

  const replay = await findReplay(actor.userId, idempotencyKey);
  if (replay) return replay;

  // Typed text can be checked now, so an urgent typed message never waits behind (or is blocked by) a rate limit.
  // A spoken one is only known after speech-to-text. If the normal limit is used up, a small separate emergency
  // allowance still lets it be heard; it is answered only if it turns out to be an emergency.
  const tooMany = () => new AppError(429, "rate_limited", "Too many voice turns right now. Please try again a little later. If this is an emergency, press the red Call 112 button.");
  let urgent: UrgentResult = "text" in input ? detectUrgent(input.text) : { urgent: false };
  let limited = false;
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
  const latency: { stt?: number; llm?: number } = {};
  let transcript: string;
  // null = the language could not be detected (typed Latin text): never guess the household language for it.
  let language: VoiceLanguage | null;
  if ("wav" in input) {
    const t0 = performance.now();
    const heard = await providers.stt.transcribe(input.wav, { signal });
    latency.stt = Math.round(performance.now() - t0);
    transcript = heard.text.trim();
    language = resolveLanguage(heard.languageCode, elder.preferredLanguage);
    urgent = detectUrgent(transcript);
    if (limited && !urgent.urgent) throw tooMany(); // heard it, it is not an emergency, and the limit is used up
  } else {
    transcript = input.text.trim();
    language = languageFromText(transcript);
  }
  if (!transcript) {
    const fallback = language ?? resolveLanguage(null, elder.preferredLanguage);
    return { status: "no_speech", language: fallback, message: NO_SPEECH[fallback] };
  }

  let reply: string;
  if (urgent.urgent) {
    reply = urgentReply(language);
  } else {
    const history = await loadHistory(actor.userId);
    const t1 = performance.now();
    reply = await providers.chat.reply({
      system: buildSystemPrompt({ elderName: elder.displayName, language, firstTurn: history.length === 0 }),
      messages: [...history, { role: "user", content: `${transcript}

${replyDirective(language)}` }],
      signal,
    });
    latency.llm = Math.round(performance.now() - t1);
    reply = limitToOneQuestion(reply);
  }
  // The spoken language follows the reply's own script, not the input's: an English question may get a Telugu answer.
  const replyLanguage = languageFromScript(reply) ?? "en-IN";

  const stored = await db.transaction(async (tx) => {
    const [elderTurn] = await tx
      .insert(schema.conversationTurns)
      .values({ householdId: actor.householdId, elderId: actor.userId, role: "elder", text: transcript, language, idempotencyKey, createdAt: startedAt })
      .onConflictDoNothing()
      .returning({ id: schema.conversationTurns.id });
    if (!elderTurn) return null; // a concurrent request with the same key won
    const repliedAt = new Date(Math.max(Date.now(), startedAt.getTime() + 1));
    const [assistantTurn] = await tx
      .insert(schema.conversationTurns)
      .values({ householdId: actor.householdId, elderId: actor.userId, role: "assistant", text: reply, language: replyLanguage, idempotencyKey, latencyMs: latency, createdAt: repliedAt })
      .returning({ id: schema.conversationTurns.id });
    // Ids and language only: the words themselves never go into the shared event feed.
    await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "voice.turn", payload: { turnId: assistantTurn.id, language: replyLanguage } });
    if (urgent.urgent) {
      // Kind only: never the words. This is guidance shown to the person; it is not an alert and nobody was contacted.
      await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "voice.urgent_guidance", payload: { turnId: assistantTurn.id, kind: urgent.kind, language: replyLanguage } });
    }
    return assistantTurn.id;
  });

  if (!stored) {
    const winner = await findReplay(actor.userId, idempotencyKey);
    if (winner) return winner;
    throw new AppError(409, "turn_in_progress", "This message is already being processed.");
  }
  return { status: "ok", turnId: stored, transcript, language: language ?? "en-IN", replyLanguage, reply, replayed: false, latencyMs: latency };
}

/** Only the elder who owns the turn can fetch it; anything else is "not found". */
async function loadReplyToSpeak(args: { actor: SessionUser; turnId: string }): Promise<{ text: string; language: VoiceLanguage }> {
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
  return { text: turn.text, language: resolveLanguage(turn.language, "en-IN") };
}

/** Speaks a stored assistant reply as one whole WAV file. */
export async function synthesizeTurn(args: { actor: SessionUser; tts: TtsProvider; turnId: string; signal?: AbortSignal }) {
  const { text, language } = await loadReplyToSpeak(args);
  return args.tts.speak(text, language, { signal: args.signal });
}

/**
 * Speaks a stored assistant reply as audio that starts playing while the rest is still being made (about 0.25 s to the
 * first audio, against 1 to 3 s for the whole clip). Providers that cannot stream fall back to the whole file.
 */
export async function synthesizeTurnStream(args: { actor: SessionUser; tts: TtsProvider; turnId: string; signal?: AbortSignal }): Promise<{ body: ReadableStream<Uint8Array>; contentType: string }> {
  const { text, language } = await loadReplyToSpeak(args);
  if (args.tts.stream) return args.tts.stream(text, language, { signal: args.signal });
  const whole = await args.tts.speak(text, language, { signal: args.signal });
  return { body: new Response(whole.audio as BodyInit).body!, contentType: whole.contentType };
}
