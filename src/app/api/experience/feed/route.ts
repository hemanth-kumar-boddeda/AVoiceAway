import { NextResponse } from "next/server";
import { requireRole } from "@/server/auth/sessions";
import { experienceFeed } from "@/server/experience";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";

/** Care Intelligence panel data. Elder session only: a caregiver (or anyone else) is refused. */
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const after = Number(req.nextUrl.searchParams.get("after") ?? 0);
  return NextResponse.json(await experienceFeed(actor, Number.isFinite(after) && after > 0 ? Math.floor(after) : 0), { headers: { "cache-control": "no-store" } });
});
