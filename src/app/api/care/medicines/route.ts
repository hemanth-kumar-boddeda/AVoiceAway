import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { AddBody, addMedicineDirect } from "@/server/care/med-drafts";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  return NextResponse.json(await addMedicineDirect(actor, AddBody.parse(await req.json())), { status: 201, headers: { "cache-control": "no-store" } });
});
