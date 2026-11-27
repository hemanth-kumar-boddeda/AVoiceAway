import { NextResponse } from "next/server";
import { getCareSummary } from "@/server/care/summary";
import { route, sessionFromRequest } from "@/server/http";
import { requireRole } from "@/server/auth/sessions";

export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder", "caregiver");
  return NextResponse.json(await getCareSummary(actor), { headers: { "cache-control": "no-store" } });
});
