import { NextResponse } from "next/server";
import { z } from "zod";
import { parseWavInfo } from "@/lib/wav";
import { requireRole } from "@/server/auth/sessions";
import { AppError } from "@/server/errors";
import { log } from "@/server/log";
import { route, sessionFromRequest } from "@/server/http";
import { getProviders, requireConfigured } from "@/server/providers";
import { spokenNumbers, stripDirections } from "@/server/voice/speech";
import { runVoiceTurn } from "@/server/voice/turn";
import { enabled as streamingOn, find as findPrepared, geminiQuota, prepare } from "@/server/voice/prepared";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2_000_000; // 30 s of 16 kHz mono 16-bit audio is ~960 KB
const MAX_SECONDS = 30; // Sarvam's REST endpoint is meant for audio under 30 s
const KEY = /^[A-Za-z0-9_-]{8,64}$/;
const TextBody = z.object({ text: z.string().trim().min(1).max(1000), spoken: z.boolean().optional() });

/** Counts every model call against the free tier's requests-per-minute, so speculation never crowds out a confirmed turn. */
const counted = (p: ReturnType<typeof getProviders>): ReturnType<typeof getProviders> => ({ ...p, chat: { ...p.chat, reply: (a) => (geminiQuota.note(), p.chat.reply(a)) } });

export const POST = route(async (req) => {
  const began = performance.now();
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const idempotencyKey = req.headers.get("idempotency-key") ?? "";
  if (!KEY.test(idempotencyKey)) throw new AppError(400, "bad_request", "Missing or invalid Idempotency-Key header.");
  if (streamingOn() && req.headers.get("x-voice-cancel") === "1") return (findPrepared(idempotencyKey, actor.userId)?.cancel(), new NextResponse(null, { status: 204 }));
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw new AppError(413, "too_large", "Recording is too large.");

  let input: { wav: Uint8Array } | { text: string; spoken?: boolean };
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    requireConfigured(["sarvam"]); // speech recognition needs its provider; the model key is checked only when a turn reaches the model
    const file = (await req.formData()).get("audio");
    if (!(file instanceof File) || file.size === 0 || file.size > MAX_BODY_BYTES) throw new AppError(400, "bad_audio", "Send a WAV recording in the 'audio' field.");
    const wav = new Uint8Array(await file.arrayBuffer());
    try {
      const info = parseWavInfo(wav);
      if (info.durationSeconds > MAX_SECONDS) throw new Error("too long");
    } catch {
      throw new AppError(400, "bad_audio", `Send a valid WAV recording of at most ${MAX_SECONDS} seconds.`);
    }
    input = { wav };
  } else {
    const { text, spoken } = TextBody.parse(await req.json());
    // No key check here: emergencies, app commands, goodbye, settings and yes/no answers are code, and the model call fails with not_configured only when a turn really needs it.
    input = { text, spoken };
  }

  // VOICE_STREAMING (default off): "prepare" starts the turn early and holds the commit; "commit" confirms it. Anything else is the ordinary path.
  const mode = streamingOn() && "wav" in input ? (req.headers.get("x-voice-prepare") === "1" ? "prepare" : req.headers.get("x-voice-commit") === "1" ? "commit" : null) : null;
  const prepared = mode === "commit" ? findPrepared(idempotencyKey, actor.userId) : null;
  // The prepared audio must be the same utterance: a recording longer by more than the closing-silence slack means speech resumed.
  const sameUtterance = prepared && "wav" in input && Math.abs(input.wav.length - prepared.bytes) <= 19_200;
  if (mode === "prepare" && "wav" in input) {
    if (!geminiQuota.speculationAllowed()) return new NextResponse(null, { status: 204, headers: { "x-voice-prepared": "skipped-quota" } });
    const wav = input.wav;
    prepare(idempotencyKey, actor.userId, wav.length, (gate, stop) => {
      const limit = AbortSignal.any([stop, AbortSignal.timeout(Number(process.env.SPOKEN_MODEL_TIMEOUT_MS) || 8000)]);
      return runVoiceTurn({ actor, providers: counted(getProviders()), input: { wav }, idempotencyKey, signal: limit, beforeCommit: gate });
    });
    return new NextResponse(null, { status: 202, headers: { "cache-control": "no-store", "x-voice-prepared": "started" } });
  }
  if (mode === "commit" && prepared && sameUtterance) {
    prepared.commit();
    const result = (await prepared.result.catch(() => null)) as Awaited<ReturnType<typeof runVoiceTurn>> | null;
    if (result) {
      const timed = result.status === "ok" ? { latencyMs: { ...result.latencyMs, handlerMs: Math.round(performance.now() - began) } } : {};
      return NextResponse.json({ ...result, ...timed, prepared: true }, { headers: { "cache-control": "no-store" } });
    }
    // The preparation failed or was cancelled: nothing was written, so the ordinary path below simply runs the turn.
  } else if (mode === "commit" && prepared) prepared.cancel(); // not the same utterance (speech resumed): start over

  // Silence is worse than an honest failure on a live conversation: all model calls of a spoken turn share one limit.
  // A turn that runs out is not stored, so nothing is written and a retry with the same key is safe.
  // The microphone path sends a recording ("wav"), so it is a spoken turn too: it was the one path this limit did not cover.
  const limit = "wav" in input || input.spoken ? AbortSignal.timeout(Number(process.env.SPOKEN_MODEL_TIMEOUT_MS) || 8000) : null;
  const signal = limit ? AbortSignal.any([req.signal, limit]) : req.signal;

  const progress: { stage?: string } = {};
  const result = await runVoiceTurn({ progress, actor, providers: streamingOn() ? counted(getProviders()) : getProviders(), input, idempotencyKey, signal, unheard: req.headers.get("x-reply-unheard") === "1" }).catch((err) => {
    // Our limit, not the person cancelling: say so, so the client reports a failure rather than a cancellation.
    if (limit?.aborted && !req.signal.aborted) log.warn("api.model_timeout", { ms: Math.round(performance.now() - began), stage: progress.stage ?? "?" });
    if (limit?.aborted && !req.signal.aborted) throw new AppError(504, "model_timeout", "The reply took too long.");
    throw err;
  });
  // A streaming client speaks the reply with its own voice engine, so it needs the words as they should be said.
  const speech = "spoken" in input && input.spoken && result.status === "ok" ? { speech: spokenNumbers(stripDirections(result.reply), result.replyLanguage) } : {};
  // handlerMs is the whole request on the server; the browser subtracts it from its own fetch time to find network and upload time.
  const timed = result.status === "ok" ? { latencyMs: { ...result.latencyMs, handlerMs: Math.round(performance.now() - began) } } : {};
  return NextResponse.json({ ...result, ...timed, ...speech }, { headers: { "cache-control": "no-store" } });
});
