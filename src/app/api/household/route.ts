import { NextResponse } from "next/server";
import { z } from "zod";
import { createRealHousehold } from "@/server/auth/real-household";
import { consumeRateLimit } from "@/server/rate-limit";
import { apiError, clientIp, deviceLabel, route, setSessionCookie } from "@/server/http";

const Body = z.object({ displayName: z.string().max(60) });

// Elder-first start of a real household. Closed (403) unless the operator sets REAL_HOUSEHOLDS_ENABLED=1.
export const POST = route(async (req) => {
  const limit = await consumeRateLimit(`household:${clientIp(req)}`, 5, 3600);
  if (!limit.allowed) return apiError(429, "rate_limited", "Too many attempts. Try later.", { "retry-after": String(limit.retryAfterSeconds) });
  const { displayName } = Body.parse(await req.json());
  const created = await createRealHousehold({ displayName, deviceLabel: deviceLabel(req) });
  const res = NextResponse.json({ role: "elder" }, { status: 201 });
  setSessionCookie(res, req, created.token, "elder");
  return res;
});
