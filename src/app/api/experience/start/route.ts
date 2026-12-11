import { NextResponse } from "next/server";
import { networkLimit } from "@/server/network-limit";
import { startExperience } from "@/server/experience";
import { apiError, route, setSessionCookie } from "@/server/http";
import { isPresenterRequest } from "@/server/presenter";

export const dynamic = "force-dynamic";

/** Presenter start of /experience: one fresh synthetic household, with a separate elder session and caregiver session. */
export const POST = route(async (req) => {
  // The authenticated presenter is not held to the per-network limit (on a shared venue network it would otherwise share one
  // bucket with every visitor); the household count is still bounded by the demo cleanup and the global speech caps.
  const presenter = isPresenterRequest(req);
  const limit = await networkLimit(req, "demo", 10, 3600);
  if (!limit.allowed) return apiError(429, "rate_limited", "Too many demo households from this network. Try later.", { "retry-after": String(limit.retryAfterSeconds) });
  const { caregiverToken, elderToken } = await startExperience("Experience", { presenter });
  const res = NextResponse.json({ ok: true }, { status: 201, headers: { "cache-control": "no-store" } });
  setSessionCookie(res, req, caregiverToken, "caregiver");
  setSessionCookie(res, req, elderToken, "elder");
  return res;
});
