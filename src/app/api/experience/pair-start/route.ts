import { NextResponse } from "next/server";
import { networkLimit } from "@/server/network-limit";
import { startPairing } from "@/server/experience";
import { apiError, route, setSessionCookie } from "@/server/http";
import { isPresenterRequest } from "@/server/presenter";

export const dynamic = "force-dynamic";

/** Presenter start, step 1: a fresh synthetic household for the family side, and a one-time code to type on the elder's phone. */
export const POST = route(async (req) => {
  // The authenticated presenter is not held to the per-network limit (on a shared venue network it would otherwise share one
  // bucket with every visitor); the household count is still bounded by the demo cleanup and the global speech caps.
  const presenter = isPresenterRequest(req);
  const limit = await networkLimit(req, "demo", 10, 3600);
  if (!limit.allowed) return apiError(429, "rate_limited", "Too many demo households from this network. Try later.", { "retry-after": String(limit.retryAfterSeconds) });
  const { caregiverToken, code } = await startPairing("Experience", { presenter });
  const res = NextResponse.json({ code }, { status: 201, headers: { "cache-control": "no-store" } });
  setSessionCookie(res, req, caregiverToken, "caregiver");
  return res;
});
