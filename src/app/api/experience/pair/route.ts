import { NextResponse } from "next/server";
import { z } from "zod";
import { finishPairing } from "@/server/experience";
import { consumeRateLimit } from "@/server/rate-limit";
import { apiError, clientIp, route, setSessionCookie } from "@/server/http";

export const dynamic = "force-dynamic";

const Body = z.object({ code: z.string().max(32), name: z.string().max(60).optional() });

/** Presenter start, step 2: the elder's phone enters the code. The name is optional; without it she says it by voice. */
export const POST = route(async (req) => {
  const limit = await consumeRateLimit(`pair:${clientIp(req)}`, 10, 600);
  if (!limit.allowed) return apiError(429, "rate_limited", "Too many pairing attempts. Please wait and try again.", { "retry-after": String(limit.retryAfterSeconds) });
  const body = Body.parse(await req.json());
  const token = await finishPairing(body.code, "Experience", body.name);
  const res = NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  setSessionCookie(res, req, token, "elder");
  return res;
});
