import { callAudioFor } from "@/server/alerts/service";
import { verifyTwimlToken } from "@/server/alerts/telephony";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";
import { getProviders } from "@/server/providers";
import { withSpeechTier } from "@/server/voice/budget";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The clip Twilio plays when a family member's call is answered, in their own preferred language (Twilio has no Telugu voice).
 * Locked by the per-call token that only this server can make. The words are rebuilt from the database, so nothing in the request
 * changes what is said, and the text-to-speech call is charged to the speech budget (the presenter reservation) like every other one.
 */
export const GET = route(async (req) => {
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!token) throw new AppError(503, "telephony_not_configured", "Not configured.");
  const n = req.nextUrl.searchParams.get("n") ?? "";
  if (!UUID.test(n)) throw new AppError(404, "not_found", "Not found.");
  if (!verifyTwimlToken(token, n, req.nextUrl.searchParams.get("t"))) throw new AppError(403, "bad_token", "Not allowed.");
  const clip = await callAudioFor(n);
  if (!clip) throw new AppError(404, "not_found", "Not found.");
  // callAudioFor returns a clip only for a presenter-started household that may ring, so this speech uses the presenter reservation.
  const { audio, contentType } = await withSpeechTier("presenter", () => getProviders().tts.speak(clip.text, clip.language, { voice: "female" }));
  return new Response(Buffer.from(audio), { headers: { "content-type": contentType, "cache-control": "no-store" } });
});
