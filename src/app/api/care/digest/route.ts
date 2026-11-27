import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { getCareDigest } from "@/server/care/digest";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";

// Consent-gated for caregivers (403 consent_required until the elder agrees); an elder reads their own.
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder", "caregiver");
  const days = Number(req.nextUrl.searchParams.get("days") ?? 3);
  return NextResponse.json(await getCareDigest(actor, days), { headers: { "cache-control": "no-store" } });
});
