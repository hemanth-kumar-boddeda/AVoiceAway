import type { NextRequest } from "next/server";
import { clientIp } from "@/server/http";
import { isPresenterRequest } from "@/server/presenter";
import { consumeRateLimit } from "@/server/rate-limit";

/**
 * A per-network limit (key `<prefix>:<client ip>`) that the signed-in presenter is not held to. Until the host's proxy behaviour is
 * confirmed, CLIENT_IP_SOURCE stays `none` and every visitor shares ONE bucket per prefix, so a busy venue could otherwise use up
 * the presenter's demo households or pairing attempts. Everyone else is limited exactly as before.
 */
export async function networkLimit(req: NextRequest, prefix: string, limit: number, windowSeconds: number) {
  if (isPresenterRequest(req)) return { allowed: true, retryAfterSeconds: 0 };
  return consumeRateLimit(`${prefix}:${clientIp(req)}`, limit, windowSeconds);
}
