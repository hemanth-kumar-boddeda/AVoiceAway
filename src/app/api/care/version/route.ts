import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { getFeedVersion } from "@/server/care/dashboard";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";

// Cheap poll: just the newest number in this household's care feed. A caregiver's dashboard fetches the full day only when it changes.
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder", "caregiver");
  return NextResponse.json({ version: await getFeedVersion(actor.householdId), serverTime: new Date().toISOString() }, { headers: { "cache-control": "no-store" } });
});
