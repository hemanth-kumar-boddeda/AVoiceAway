import { NextResponse } from "next/server";
import { startExperience } from "@/server/experience";
import { consumeRateLimit } from "@/server/rate-limit";
import { apiError, clientIp, route, setSessionCookie } from "@/server/http";

export const dynamic = "force-dynamic";

/** Presenter start of /experience: one fresh synthetic household, with a separate elder session and caregiver session. */
export const POST = route(async (req) => {
  const limit = await consumeRateLimit(`demo:${clientIp(req)}`, 10, 3600);
  if (!limit.allowed) return apiError(429, "rate_limited", "Too many demo households from this network. Try later.", { "retry-after": String(limit.retryAfterSeconds) });
  const { caregiverToken, elderToken } = await startExperience("Experience");
  const res = NextResponse.json({ ok: true }, { status: 201, headers: { "cache-control": "no-store" } });
  setSessionCookie(res, req, caregiverToken, "caregiver");
  setSessionCookie(res, req, elderToken, "elder");
  return res;
});
