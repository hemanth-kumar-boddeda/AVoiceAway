import { NextResponse } from "next/server";
import { listDevices, requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";

export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  return NextResponse.json({ devices: await listDevices(actor) }, { headers: { "cache-control": "no-store" } });
});
