import { NextResponse } from "next/server";
import { revokeSession } from "@/server/auth/sessions";
import { clearSessionCookie, route, sessionFromRequest } from "@/server/http";

export const POST = route(async (req) => {
  const actor = await sessionFromRequest(req);
  if (actor) await revokeSession(actor, actor.sessionId);
  const res = NextResponse.json({ signedOut: true });
  clearSessionCookie(res, req);
  return res;
});
