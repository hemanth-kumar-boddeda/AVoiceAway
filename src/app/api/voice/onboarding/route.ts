import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";
import { quietPrompt, startOnboarding } from "@/server/voice/onboarding";

export const dynamic = "force-dynamic";

// A fixed sentence stored as a reply, for the client to speak: the first greeting, or with ?quiet=1 the one prompt after a silence.
// No model call, no spend beyond speaking it, and silence never raises an alert.
export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const spoken = req.nextUrl.searchParams.get("quiet") === "1" ? await quietPrompt(actor) : await startOnboarding(actor);
  return NextResponse.json(spoken ? { active: true, ...spoken } : { active: false }, { headers: { "cache-control": "no-store" } });
});
