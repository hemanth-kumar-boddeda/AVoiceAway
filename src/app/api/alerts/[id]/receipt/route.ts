import { NextResponse } from "next/server";
import { recordReceipt } from "@/server/alerts/service";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The caregiver's screen drew the alert: the only evidence that an in-app notification was delivered. */
export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: { code: "not_found", message: "Alert not found." } }, { status: 404 });
  await recordReceipt(actor, id);
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
