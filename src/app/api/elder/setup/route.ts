import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";
import { getSetup, SETUP_LANGUAGES, setSetup } from "@/server/voice/persona";

export const dynamic = "force-dynamic";
const Body = z.object({ language: z.enum(SETUP_LANGUAGES).optional(), name: z.string().max(60).optional(), onboarded: z.literal(true).optional() });

/** First-run setup: the elder's language, optional name and "finished or skipped". Voice and manner use /api/voice/preferences. */
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  return NextResponse.json(await getSetup(actor.userId), { headers: { "cache-control": "no-store" } });
});

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  return NextResponse.json(await setSetup(actor.userId, Body.parse(await req.json())));
});
