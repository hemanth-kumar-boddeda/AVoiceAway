import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";
import { COMPANION_ADDRESSES, COMPANION_STYLES, COMPANION_VOICES, getPersona, setPersona, SPEECH_PACES } from "@/server/voice/persona";

export const dynamic = "force-dynamic";
const Body = z.object({ voice: z.enum(COMPANION_VOICES).optional(), style: z.enum(COMPANION_STYLES).optional(), address: z.enum(COMPANION_ADDRESSES).optional(), pace: z.enum(SPEECH_PACES).optional() });

// The elder chooses how AVoiceAway sounds and speaks. Affects later replies only; stored replies and records are untouched.
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  return NextResponse.json(await getPersona(actor.userId), { headers: { "cache-control": "no-store" } });
});

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  return NextResponse.json(await setPersona(actor.userId, Body.parse(await req.json())));
});
