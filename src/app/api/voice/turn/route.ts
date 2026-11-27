import { NextResponse } from "next/server";
import { z } from "zod";
import { parseWavInfo } from "@/lib/wav";
import { requireRole } from "@/server/auth/sessions";
import { AppError } from "@/server/errors";
import { route, sessionFromRequest } from "@/server/http";
import { getProviders, requireConfigured } from "@/server/providers";
import { runVoiceTurn } from "@/server/voice/turn";
import { detectUrgent } from "@/server/voice/urgent";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2_000_000; // 30 s of 16 kHz mono 16-bit audio is ~960 KB
const MAX_SECONDS = 30; // Sarvam's REST endpoint is meant for audio under 30 s
const KEY = /^[A-Za-z0-9_-]{8,64}$/;
const TextBody = z.object({ text: z.string().trim().min(1).max(1000) });

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const idempotencyKey = req.headers.get("idempotency-key") ?? "";
  if (!KEY.test(idempotencyKey)) throw new AppError(400, "bad_request", "Missing or invalid Idempotency-Key header.");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) throw new AppError(413, "too_large", "Recording is too large.");

  let input: { wav: Uint8Array } | { text: string };
  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    requireConfigured(["sarvam", "llm"]);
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
    const { text } = TextBody.parse(await req.json());
    // An emergency is answered with fixed guidance and never touches the model, so it must not be refused for a missing key.
    if (!detectUrgent(text).urgent) requireConfigured(["llm"]);
    input = { text };
  }

  const result = await runVoiceTurn({ actor, providers: getProviders(), input, idempotencyKey, signal: req.signal });
  return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
});
