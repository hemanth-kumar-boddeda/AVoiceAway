import { NextResponse } from "next/server";
import { networkLimit } from "@/server/network-limit";
import { z } from "zod";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { apiError, deviceLabel, route, setSessionCookie } from "@/server/http";

const Body = z.object({ kind: z.enum(["fresh", "sample"]).optional() });

export const POST = route(async (req) => {
  const limit = await networkLimit(req, "demo", 10, 3600);
  if (!limit.allowed) {
    return apiError(429, "rate_limited", "Too many demo households from this network. Try later.", {
      "retry-after": String(limit.retryAfterSeconds),
    });
  }
  const { kind } = Body.parse(await req.json().catch(() => ({})));
  const demo = await createSyntheticDemoHousehold({ deviceLabel: deviceLabel(req), kind });
  const res = NextResponse.json({ role: "caregiver" }, { status: 201 });
  setSessionCookie(res, req, demo.token, "caregiver");
  return res;
});
