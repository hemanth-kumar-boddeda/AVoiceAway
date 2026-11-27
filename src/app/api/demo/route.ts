import { NextResponse } from "next/server";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { consumeRateLimit } from "@/server/rate-limit";
import { apiError, clientIp, deviceLabel, route, setSessionCookie } from "@/server/http";

export const POST = route(async (req) => {
  const limit = await consumeRateLimit(`demo:${clientIp(req)}`, 10, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many demo households from this network. Try later.", {
      "retry-after": String(limit.retryAfterSeconds),
    });
  }
  const demo = await createSyntheticDemoHousehold({ deviceLabel: deviceLabel(req) });
  const res = NextResponse.json({ role: "caregiver" }, { status: 201 });
  setSessionCookie(res, req, demo.token, "caregiver");
  return res;
});
