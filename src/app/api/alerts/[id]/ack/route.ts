import { NextResponse } from "next/server";
import { acknowledgeAlert } from "@/server/alerts/service";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A caregiver says "I have seen this alert". It does not mean help is on the way. */
export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: { code: "not_found", message: "Alert not found." } }, { status: 404 });
  return NextResponse.json(await acknowledgeAlert(actor, id), { headers: { "cache-control": "no-store" } });
});
