import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, revokeSession } from "@/server/auth/sessions";
import { clearSessionCookie, route, sessionFromRequest } from "@/server/http";

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const actor = requireRole(await sessionFromRequest(req), "elder", "caregiver");
  const id = z.uuid().parse((await ctx.params).id);
  await revokeSession(actor, id);
  const res = NextResponse.json({ revoked: true });
  if (id === actor.sessionId) clearSessionCookie(res, req);
  return res;
});
