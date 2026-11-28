import { NextResponse } from "next/server";
import { elderAlertStatus } from "@/server/alerts/service";
import { requireRole } from "@/server/auth/sessions";
import { getDb } from "@/server/db";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";

/** Elder: the real state of their latest alert, in their language. */
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const row = await getDb().query.users.findFirst({ where: (u, { eq }) => eq(u.id, actor.userId) });
  return NextResponse.json({ alert: await elderAlertStatus(actor, row?.preferredLanguage ?? "en-IN") }, { headers: { "cache-control": "no-store" } });
});
