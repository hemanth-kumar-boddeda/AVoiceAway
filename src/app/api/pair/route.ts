import { NextResponse } from "next/server";
import { z } from "zod";
import { redeemInvite } from "@/server/auth/invites";
import { consumeRateLimit } from "@/server/rate-limit";
import { apiError, clientIp, deviceLabel, route, setSessionCookie } from "@/server/http";

const Body = z.object({ code: z.string().max(32), displayName: z.string().max(60).optional() });

const PAIR_ATTEMPTS_PER_WINDOW = 10;

export const POST = route(async (req) => {
  // Counted before validation so wrong guesses consume the budget.
  const limit = await consumeRateLimit(`pair:${clientIp(req)}`, PAIR_ATTEMPTS_PER_WINDOW, 600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many pairing attempts. Please wait and try again.", {
      "retry-after": String(limit.retryAfterSeconds),
    });
  }
  const body = Body.parse(await req.json());
  const paired = await redeemInvite({ code: body.code, displayName: body.displayName, deviceLabel: deviceLabel(req) });
  const res = NextResponse.json({ role: paired.role });
  setSessionCookie(res, req, paired.token, paired.role);
  return res;
});
