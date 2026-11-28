import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { AppError } from "@/server/errors";
import { route } from "@/server/http";
import { runTick } from "@/server/proactive/tick";

export const dynamic = "force-dynamic";

/** For an external scheduler (a cron job, a hosting platform's cron). Protected by CRON_SECRET; without it the endpoint is closed. */
export const POST = route(async (req) => {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) throw new AppError(503, "tick_not_configured", "CRON_SECRET is not set, so the tick endpoint is closed.");
  const given = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(secret);
  if (given.length !== want.length || !timingSafeEqual(given, want)) throw new AppError(401, "unauthorized", "Not allowed.");
  return NextResponse.json(await runTick(), { headers: { "cache-control": "no-store" } });
});
