import { callTwimlFor } from "@/server/alerts/service";
import { verifyTwilioSignature, verifyTwimlToken } from "@/server/alerts/telephony";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Twilio fetches this when an alert call is answered (trial accounts refuse inline TwiML, so the call carries this URL).
 * Two locks. (1) The URL carries a token only this server can make, valid for ONE notification id. (2) Twilio's signature
 * over the exact URL and fields, checked whenever Twilio sends one; it did not send one on a trial account's Url fetch,
 * so a missing signature is allowed only WITH a valid token, and a wrong signature is always refused.
 * The id must be one of OUR call notifications. The words are rebuilt from the database, so nothing in the request changes what is said.
 */
export const POST = route(async (req) => {
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const base = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (!token || !base) throw new AppError(503, "telephony_not_configured", "Not configured.");
  const params = Object.fromEntries([...(await req.formData()).entries()].map(([k, v]) => [k, String(v)]));
  const n = req.nextUrl.searchParams.get("n") ?? "";
  if (!UUID.test(n)) throw new AppError(404, "not_found", "Not found.");
  if (!verifyTwimlToken(token, n, req.nextUrl.searchParams.get("t"))) throw new AppError(403, "bad_token", "Not allowed.");
  const sig = req.headers.get("x-twilio-signature");
  if (sig && !verifyTwilioSignature(token, `${base}${req.nextUrl.pathname}${req.nextUrl.search}`, params, sig)) throw new AppError(403, "bad_signature", "Not allowed.");
  const xml = await callTwimlFor(n, base, token);
  if (!xml) throw new AppError(404, "not_found", "Not found.");
  return new Response(xml, { headers: { "content-type": "text/xml", "cache-control": "no-store" } });
});
