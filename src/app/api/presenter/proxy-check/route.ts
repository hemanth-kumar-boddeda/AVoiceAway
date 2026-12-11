import { NextResponse } from "next/server";
import { apiError, clientIp, clientIpSource, route } from "@/server/http";
import { isPresenterRequest } from "@/server/presenter";

export const dynamic = "force-dynamic";

/**
 * Presenter only: shows how the host's proxies present the client address, so CLIENT_IP_SOURCE can be set from evidence rather
 * than assumption. Compare `xForwardedFor` with your own public IP (and send a request with a made-up X-Forwarded-For to see where
 * it lands). Nothing here is logged or stored.
 */
export const GET = route(async (req) => {
  if (!isPresenterRequest(req)) return apiError(404, "not_found", "Not found.");
  const h = req.headers;
  return NextResponse.json(
    {
      xForwardedFor: (h.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
      xRealIp: h.get("x-real-ip"),
      cfConnectingIp: h.get("cf-connecting-ip"),
      trueClientIp: h.get("true-client-ip"),
      configuredSource: clientIpSource(),
      resolvedClientIp: clientIp(req),
    },
    { headers: { "cache-control": "no-store" } },
  );
});
