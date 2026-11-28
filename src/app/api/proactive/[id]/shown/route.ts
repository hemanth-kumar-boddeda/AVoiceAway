import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";
import { markPromptShown } from "@/server/proactive/scheduler";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The elder's device drew the prompt. Only this makes a prompt "shown". */
export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
  await markPromptShown(actor, id);
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
