import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { getDashboard } from "@/server/care/dashboard";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";

// Caregivers only, and only while the elder is sharing (403 consent_required otherwise).
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  const date = req.nextUrl.searchParams.get("date") ?? undefined;
  return NextResponse.json(await getDashboard(actor, { date }), { headers: { "cache-control": "no-store" } });
});
