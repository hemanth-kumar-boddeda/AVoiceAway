import { NextResponse } from "next/server";
import { applyProviderReceipt } from "@/server/alerts/service";
import { verifyTwilioSignature } from "@/server/alerts/telephony";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Twilio's delivery receipts. Believed only when Twilio's signature over the exact URL and fields checks out. */
export const POST = route(async (req) => {
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const base = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (!token || !base) throw new AppError(503, "telephony_not_configured", "Not configured.");
  const params = Object.fromEntries([...(await req.formData()).entries()].map(([k, v]) => [k, String(v)]));
  if (!verifyTwilioSignature(token, `${base}${req.nextUrl.pathname}${req.nextUrl.search}`, params, req.headers.get("x-twilio-signature"))) throw new AppError(403, "bad_signature", "Not allowed.");
  const n = req.nextUrl.searchParams.get("n") ?? "";
  if (!UUID.test(n)) throw new AppError(404, "not_found", "Not found.");
  const status = params.CallStatus ?? params.MessageStatus ?? "";
  await applyProviderReceipt(n, status, { duration: params.CallDuration });
  return NextResponse.json({ ok: true });
});
