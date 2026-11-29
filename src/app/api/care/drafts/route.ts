import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { listDrafts } from "@/server/care/med-drafts";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  return NextResponse.json({ drafts: await listDrafts(actor) }, { headers: { "cache-control": "no-store" } });
});
