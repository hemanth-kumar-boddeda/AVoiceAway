import { NextResponse } from "next/server";
import { startPairing } from "@/server/experience";
import { consumeRateLimit } from "@/server/rate-limit";
import { apiError, clientIp, route, setSessionCookie } from "@/server/http";

export const dynamic = "force-dynamic";

/** Presenter start, step 1: a fresh synthetic household for the family side, and a one-time code to type on the elder's phone. */
export const POST = route(async (req) => {
  const limit = await consumeRateLimit(`demo:${clientIp(req)}`, 10, 3600);
  if (!limit.allowed) return apiError(429, "rate_limited", "Too many demo households from this network. Try later.", { "retry-after": String(limit.retryAfterSeconds) });
  const { caregiverToken, code } = await startPairing("Experience");
  const res = NextResponse.json({ code }, { status: 201, headers: { "cache-control": "no-store" } });
  setSessionCookie(res, req, caregiverToken, "caregiver");
  return res;
});
