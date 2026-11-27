import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { requireRole, type SessionUser } from "@/server/auth/sessions";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { consumeRateLimit } from "@/server/rate-limit";
import type { ChatMessage, TtsProvider, VoiceProviders } from "@/server/providers/types";
import { languageFromScript, replyDirective, resolveLanguage, type VoiceLanguage } from "./language";
import { buildSystemPrompt } from "./prompt";

export type { VoiceProviders };

const HISTORY_TURNS = 8;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TurnLimits = { perHouseholdPerHour: number; globalPerDay: number };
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
    .where(eq(schema.conversationTurns.elderId, elderId))
    .orderBy(desc(schema.conversationTurns.createdAt))
    .limit(HISTORY_TURNS);
  const messages = rows.reverse().map((r): ChatMessage => ({ role: r.role === "elder" ? "user" : "assistant", content: r.text }));
  // The Messages API needs the conversation to start with a user message.
  while (messages.length && messages[0].role === "assistant") messages.shift();
  return messages;
}

/**
 * One spoken (or typed) exchange: speech-to-text → Claude → stored turns.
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

  const hourly = await consumeRateLimit(`voice:${actor.householdId}`, limits.perHouseholdPerHour, 3600);
  const daily = await consumeRateLimit("voice:global", limits.globalPerDay, 86_400);
  if (!hourly.allowed || !daily.allowed) {
    throw new AppError(429, "rate_limited", "Too many voice turns right now. Please try again a little later.");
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
  } else {
    transcript = input.text.trim();
    language = languageFromScript(transcript);
  }
  if (!transcript) {
    const fallback = language ?? resolveLanguage(null, elder.preferredLanguage);
    return { status: "no_speech", language: fallback, message: NO_SPEECH[fallback] };
  }

  const history = await loadHistory(actor.userId);
  const t1 = performance.now();
  const reply = await providers.chat.reply({
    system: buildSystemPrompt({ elderName: elder.displayName, language }),
    messages: [...history, { role: "user", content: `${transcript}

${replyDirective(language)}` }],
    signal,
  });
  latency.llm = Math.round(performance.now() - t1);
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
    return assistantTurn.id;
  });

  if (!stored) {
    const winner = await findReplay(actor.userId, idempotencyKey);
    if (winner) return winner;
    throw new AppError(409, "turn_in_progress", "This message is already being processed.");
  }
  return { status: "ok", turnId: stored, transcript, language: language ?? "en-IN", replyLanguage, reply, replayed: false, latencyMs: latency };
}

/** Speaks a stored assistant reply. Only the elder who owns the turn can fetch it; anything else is "not found". */
export async function synthesizeTurn(args: { actor: SessionUser; tts: TtsProvider; turnId: string; signal?: AbortSignal }) {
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
  return args.tts.speak(turn.text, resolveLanguage(turn.language, "en-IN"), { signal: args.signal });
}
