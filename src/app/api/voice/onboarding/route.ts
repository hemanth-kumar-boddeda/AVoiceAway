import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";
import { startOnboarding } from "@/server/voice/onboarding";

export const dynamic = "force-dynamic";

// Starts or resumes spoken setup: returns the current question as a stored reply the client speaks. No model call, no spend beyond speaking it.
export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const started = await startOnboarding(actor);
  return NextResponse.json(started ? { active: true, ...started } : { active: false }, { headers: { "cache-control": "no-store" } });
});
