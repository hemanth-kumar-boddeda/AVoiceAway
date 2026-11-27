import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { currentProviderStatus } from "@/server/env";
import { apiError, route, sessionFromRequest } from "@/server/http";
import { getProviders, selectLlm, selectTts } from "@/server/providers";
import { recordVerification, verifyProviders } from "@/server/providers/verification";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

// Makes a few tiny real calls to Sarvam and Claude, so it is limited and needs a signed-in device.
export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder", "caregiver");
  const limit = await consumeRateLimit(`verify:${actor.householdId}`, 6, 3600);
  if (!limit.allowed) return apiError(429, "rate_limited", "Provider checks are limited to 6 per hour.", { "retry-after": String(limit.retryAfterSeconds) });
  recordVerification(await verifyProviders(getProviders(), selectLlm().provider ?? "anthropic", selectTts().provider ?? "sarvam"));
  return NextResponse.json({ providers: currentProviderStatus() }, { headers: { "cache-control": "no-store" } });
});
