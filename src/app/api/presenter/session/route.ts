import { NextResponse } from "next/server";
import { log } from "@/server/log";
import { z } from "zod";
import { apiError, clientIp, isHttps, route } from "@/server/http";
import { isPresenterRequest, issuePresenterCookie, PRESENTER_COOKIE, PRESENTER_SESSION_SECONDS, presenterConfigured, presenterTokenMatches } from "@/server/presenter";
import { consumeRateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";
const NO_STORE = { "cache-control": "no-store" };

/** Is presenter access set up on this server, and is this browser signed in as the presenter? Reveals nothing else. */
export const GET = route(async (req) => NextResponse.json({ configured: presenterConfigured(), presenter: isPresenterRequest(req) }, { headers: NO_STORE }));

/** Presenter sign-in: the secret is sent in the body (never in a URL), compared in constant time, and never stored in the cookie. */
export const POST = route(async (req) => {
  if (!presenterConfigured()) return apiError(404, "not_found", "Not found.");
  // Attempts are limited per network and overall, so the secret cannot be guessed even when every visitor shares one bucket.
  const [mine, all] = [await consumeRateLimit(`presenter-auth:${clientIp(req)}`, 10, 3600), await consumeRateLimit("presenter-auth:global", 60, 3600)];
  if (!mine.allowed || !all.allowed) return apiError(429, "rate_limited", "Too many attempts. Try later.", { "retry-after": String(Math.max(mine.retryAfterSeconds, all.retryAfterSeconds)) });
  const { token } = z.object({ token: z.string().min(1).max(512) }).parse(await req.json());
  if (!presenterTokenMatches(token)) {
    log.warn("presenter.sign_in", { outcome: "refused" });
    return apiError(403, "forbidden", "Not allowed.");
  }
  const res = NextResponse.json({ presenter: true }, { headers: NO_STORE });
  res.cookies.set(PRESENTER_COOKIE, issuePresenterCookie()!, { httpOnly: true, sameSite: "strict", secure: isHttps(req), path: "/", maxAge: PRESENTER_SESSION_SECONDS });
  log.info("presenter.sign_in", { outcome: "ok" });
  return res;
});

export const DELETE = route(async (req) => {
  const res = NextResponse.json({ presenter: false }, { headers: NO_STORE });
  res.cookies.set(PRESENTER_COOKIE, "", { httpOnly: true, sameSite: "strict", secure: isHttps(req), path: "/", maxAge: 0 });
  return res;
});
