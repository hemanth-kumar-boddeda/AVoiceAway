import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";
import { getProviders } from "@/server/providers";
import { synthesizeTurn, synthesizeTurnStream } from "@/server/voice/turn";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  // No key check here on purpose: stored emergency recordings play without any key. A live voice with no key fails with a clear message.
  const turnId = req.nextUrl.searchParams.get("turn") ?? "";
  const tts = getProviders().tts;
  // Default: a streaming MP3, so the browser starts playing within about a quarter of a second. `format=wav` returns
  // the whole file (the fallback for browsers or networks that cannot play a stream).
  if (req.nextUrl.searchParams.get("format") === "wav") {
    const { audio, contentType } = await synthesizeTurn({ actor, tts, turnId, signal: req.signal });
    return new Response(audio as BodyInit, { headers: { "content-type": contentType, "cache-control": "no-store" } });
  }
  const { body, contentType, prerecorded } = await synthesizeTurnStream({ actor, tts, turnId, signal: req.signal });
  return new Response(body, { headers: { "content-type": contentType, "cache-control": "no-store", "x-accel-buffering": "no", "x-avoiceaway-audio": prerecorded ? "prerecorded" : "live" } });
});
