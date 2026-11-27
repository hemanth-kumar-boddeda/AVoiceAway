import { NextResponse } from "next/server";
import { z } from "zod";
import { createInvite } from "@/server/auth/invites";
import { route, sessionFromRequest } from "@/server/http";
import { requireRole } from "@/server/auth/sessions";

const Body = z.object({ role: z.enum(["elder", "caregiver"]) });

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "caregiver");
  const { role } = Body.parse(await req.json());
  const invite = await createInvite(actor, role);
  return NextResponse.json(invite, { status: 201, headers: { "cache-control": "no-store" } });
});
