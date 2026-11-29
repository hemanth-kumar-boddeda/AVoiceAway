import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth/sessions";
import { deleteAllMemories, deleteMemory } from "@/server/care/memory";
import { getDb } from "@/server/db";
import { route, sessionFromRequest } from "@/server/http";

export const dynamic = "force-dynamic";
const Body = z.union([z.object({ id: z.string().uuid() }), z.object({ all: z.literal(true) })]);

// The elder's own screen button for "forget this" / "forget everything". Elder sessions only; caregivers have no access to memories.
export const DELETE = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const body = Body.parse(await req.json());
  const db = getDb();
  if ("all" in body) await db.transaction((tx) => deleteAllMemories(tx, actor.householdId, actor.userId));
  else await db.transaction((tx) => deleteMemory(tx, actor.householdId, actor.userId, body.id));
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
