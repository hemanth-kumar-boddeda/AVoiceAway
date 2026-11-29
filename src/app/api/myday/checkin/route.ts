import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth/sessions";
import { CHECKINS, recordCheckin } from "@/server/care/my-day";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";
const Body = z.object({ choice: z.enum(Object.keys(CHECKINS) as [keyof typeof CHECKINS, ...(keyof typeof CHECKINS)[]]) });

// The elder's own tap on My Day. Elder sessions only; one record per feeling per day.
export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const { choice } = Body.parse(await req.json());
  return NextResponse.json(await recordCheckin(actor, choice), { headers: { "cache-control": "no-store" } });
});
