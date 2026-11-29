import { acknowledgeByKeypress } from "@/server/alerts/service";
import { verifyTwilioSignature, verifyTwimlToken } from "@/server/alerts/telephony";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const twiml = (text: string) => new Response(`<Response><Say language="en-IN">${text}</Say></Response>`, { headers: { "content-type": "text/xml" } });

/** The caregiver pressed a key during the alert call. Pressing 1 acknowledges the alert: a person acted, so it is real evidence. */
export const POST = route(async (req) => {
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const base = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (!token || !base) throw new AppError(503, "telephony_not_configured", "Not configured.");
  const params = Object.fromEntries([...(await req.formData()).entries()].map(([k, v]) => [k, String(v)]));
  const n = req.nextUrl.searchParams.get("n") ?? "";
  if (!UUID.test(n)) throw new AppError(404, "not_found", "Not found.");
  // A signed request is believed on its signature. Twilio did not sign the Url-mode fetches of a trial account, so an UNSIGNED
  // request is believed only with the per-call token that the TwiML URL carried; a present-but-wrong signature is always refused.
  const sig = req.headers.get("x-twilio-signature");
  const ok = sig ? verifyTwilioSignature(token, `${base}${req.nextUrl.pathname}${req.nextUrl.search}`, params, sig) : verifyTwimlToken(token, n, req.nextUrl.searchParams.get("t"));
  if (!ok) throw new AppError(403, "bad_signature", "Not allowed.");
  if (params.Digits !== "1") return twiml("No key recognised. Please open AVoiceAway to acknowledge.");
  const done = await acknowledgeByKeypress(n);
  return twiml(done ? "Thank you. Marked as seen. This does not call emergency services." : "This alert was already handled.");
});
