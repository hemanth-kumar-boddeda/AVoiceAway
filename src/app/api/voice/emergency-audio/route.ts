import { requireRole } from "@/server/auth/sessions";
import { apiError, route, sessionFromRequest } from "@/server/http";
import { asLanguage } from "@/server/alerts/messages";
import { readEmergencyClip } from "@/server/voice/voice-cache";

export const dynamic = "force-dynamic";

/**
 * The approved stored recording of the fixed emergency guidance, for the elder's browser to keep in memory so it can still PLAY the
 * guidance if the connection drops later. It never makes audio: with no approved recording it answers 404 and costs nothing.
 * Keeping a copy does not make emergency detection or alerts work offline; those still need the internet.
 */
export const GET = route(async (req) => {
  requireRole(await sessionFromRequest(req), "elder");
  const language = asLanguage(req.nextUrl.searchParams.get("lang"));
  const clip = await readEmergencyClip(language);
  if (!clip) return apiError(404, "no_recording", "No approved recording.");
  return new Response(clip.audio as BodyInit, { headers: { "content-type": clip.contentType, "cache-control": "private, max-age=86400", "x-avoiceaway-audio": "prerecorded" } });
});
