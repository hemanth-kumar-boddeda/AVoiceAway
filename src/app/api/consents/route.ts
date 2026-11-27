import { NextResponse } from "next/server";
import { z } from "zod";
import { setConsent } from "@/server/consent";
import { route, sessionFromRequest } from "@/server/http";
import { requireRole } from "@/server/auth/sessions";

const Body = z.object({ granted: z.boolean() });

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const { granted } = Body.parse(await req.json());
  await setConsent(actor, granted);
  return NextResponse.json({ granted });
});
