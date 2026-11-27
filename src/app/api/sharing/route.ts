import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth/sessions";
import { getSharing, SHARING_CATEGORIES, setSharingCategory } from "@/server/consent";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";
const Body = z.object({ category: z.enum(SHARING_CATEGORIES), shared: z.boolean() });

// The elder decides which kinds of information family may see (under the master consent).
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  return NextResponse.json(await getSharing(actor.householdId), { headers: { "cache-control": "no-store" } });
});

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const { category, shared } = Body.parse(await req.json());
  await setSharingCategory(actor, category, shared);
  return NextResponse.json(await getSharing(actor.householdId));
});
