import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { markSeen } from "@/server/care/dashboard";
import { route, sessionFromRequest } from "@/server/http";

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  return NextResponse.json(await markSeen(actor), { headers: { "cache-control": "no-store" } });
});
