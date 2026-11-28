import { NextResponse } from "next/server";
import { closeAlertByElder } from "@/server/alerts/service";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The elder says it was a false alarm. Messages already sent cannot be taken back; the family still sees it was raised. */
export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: { code: "not_found", message: "Alert not found." } }, { status: 404 });
  await closeAlertByElder(actor, id);
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
