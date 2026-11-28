import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { E164 } from "@/server/alerts/telephony";
import { requireRole } from "@/server/auth/sessions";
import { getDb, schema } from "@/server/db";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";
// A caregiver enters their OWN number, in international format (+91...). Empty clears it.
const Body = z.object({ phone: z.string().trim().regex(E164, "Use international format, for example +919876543210").nullable() });

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  const { phone } = Body.parse(await req.json());
  await getDb().update(schema.users).set({ phone }).where(eq(schema.users.id, actor.userId));
  return NextResponse.json({ phone }, { headers: { "cache-control": "no-store" } });
});
