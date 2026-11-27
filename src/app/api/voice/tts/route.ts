import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";
import { getProviders, requireConfigured } from "@/server/providers";
import { synthesizeTurn } from "@/server/voice/turn";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  requireConfigured(["sarvam"]);
  const { audio, contentType } = await synthesizeTurn({ actor, tts: getProviders().tts, turnId: req.nextUrl.searchParams.get("turn") ?? "", signal: req.signal });
  return new Response(audio as BodyInit, { headers: { "content-type": contentType, "cache-control": "no-store" } });
});
