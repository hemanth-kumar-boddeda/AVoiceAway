import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { getFeedVersion } from "@/server/care/dashboard";
import { hasActiveConsent } from "@/server/consent";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";

// Cheap poll: just the newest number in this household's care feed. A caregiver's dashboard fetches the full day only when it changes.
// The number moves whenever the elder records something, so without the elder's active consent a caregiver gets null: otherwise
// the changing counter would still reveal when the elder spoke or reported, after sharing was withdrawn.
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder", "caregiver");
  const visible = actor.role === "elder" || (await hasActiveConsent(actor.householdId));
  return NextResponse.json({ version: visible ? await getFeedVersion(actor.householdId) : null, serverTime: new Date().toISOString() }, { headers: { "cache-control": "no-store" } });
});
