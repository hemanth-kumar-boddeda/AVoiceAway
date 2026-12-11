import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/server/auth/sessions";
import { route, sessionFromRequest } from "@/server/http";
import { appendTiming } from "@/server/voice/timing-log";

export const dynamic = "force-dynamic";

// Numbers only, by construction (see src/lib/voice-timing.ts): the browser's own timing row, saved so nobody has to copy localStorage.
const Row = z.object({ kind: z.enum(["turn", "barge"]) }).catchall(z.number().finite());

export const POST = route(async (req) => {
  requireRole(await sessionFromRequest(req), "elder");
  await appendTiming(Row.parse(await req.json()));
  return new NextResponse(null, { status: 204 });
});
