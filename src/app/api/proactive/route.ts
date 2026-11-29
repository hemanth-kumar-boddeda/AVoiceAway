import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";
import { duePrompts, proactiveEnabled, setProactiveEnabled } from "@/server/proactive/scheduler";

export const dynamic = "force-dynamic";
const noStore = { "cache-control": "no-store" };

/** Elder: whether AVoiceAway may speak first, and what is waiting for them. */
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const enabled = await proactiveEnabled(actor.userId);
  return NextResponse.json({ enabled, prompts: enabled ? await duePrompts(actor) : [] }, { headers: noStore });
});

export const POST = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const { enabled } = z.object({ enabled: z.boolean() }).parse(await req.json());
  await setProactiveEnabled(actor, enabled);
  return NextResponse.json({ enabled }, { headers: noStore });
});
