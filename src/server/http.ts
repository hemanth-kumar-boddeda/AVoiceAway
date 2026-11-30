import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { AppError } from "@/server/errors";
import { ProviderError } from "@/server/providers/types";
import { laneCookie, laneOfRequest, SESSION_COOKIE, sessionCookieOptions, type Lane } from "@/server/auth/cookies";
import { resolveSession, SESSION_TTL_DAYS, type Role, type SessionUser } from "@/server/auth/sessions";

/** `lane` is the screen's own role lane (see cookies.ts); without one, the plain session cookie is used. */
export async function currentUser(lane?: Lane): Promise<SessionUser | null> {
  const jar = await cookies();
  return resolveSession((lane && jar.get(laneCookie(lane))?.value) || jar.get(SESSION_COOKIE)?.value);
}

export function sessionFromRequest(req: NextRequest) {
  const lane = laneOfRequest(req.nextUrl.pathname, req.headers.get("referer"));
  return resolveSession((lane && req.cookies.get(laneCookie(lane))?.value) || req.cookies.get(SESSION_COOKIE)?.value);
}

function isHttps(req: NextRequest) {
  return req.nextUrl.protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
}

export function setSessionCookie(res: NextResponse, req: NextRequest, token: string, role: Role) {
  const options = sessionCookieOptions({ secure: isHttps(req), maxAgeSeconds: SESSION_TTL_DAYS[role] * 86_400 });
  res.cookies.set(SESSION_COOKIE, token, options);
  res.cookies.set(laneCookie(role), token, options);
}

export function clearSessionCookie(res: NextResponse, req: NextRequest) {
  const gone = sessionCookieOptions({ secure: isHttps(req), maxAgeSeconds: 0 });
  for (const name of [SESSION_COOKIE, laneCookie("elder"), laneCookie("caregiver")]) res.cookies.set(name, "", gone);
}

/** Best effort: first X-Forwarded-For hop (set by the hosting proxy), else a shared bucket. */
export function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

/** CSRF defence in addition to SameSite=Lax: browsers always send Origin on cross-site POSTs. */
function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (new URL(origin).host !== host) throw new AppError(403, "bad_origin", "Cross-site request rejected.");
}

export function deviceLabel(req: NextRequest) {
  const ua = req.headers.get("user-agent") ?? "";
  const kind = /android/i.test(ua) ? "Android" : /iphone|ipad/i.test(ua) ? "iPhone/iPad" : /mobile/i.test(ua) ? "Mobile" : "Browser";
  return `${kind} device`;
}

export function apiError(status: number, code: string, message: string, headers?: HeadersInit) {
  return NextResponse.json({ error: { code, message } }, { status, headers });
}

/** Wraps a route: origin check on mutations, AppError/zod mapping, no internal details leaked. */
export function route<C>(handler: (req: NextRequest, ctx: C) => Promise<Response>) {
  return async (req: NextRequest, ctx: C) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") assertSameOrigin(req);
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof AppError) return apiError(err.status, err.code, err.message);
      if (err instanceof ProviderError) {
        // 503, not 502 or 504: tunnels and CDNs (Cloudflare) replace a 502/504 body with their own page, which hid the real reason.
        const mapped = { not_configured: [503, "provider_not_configured"], rejected: [503, "provider_rejected"], unavailable: [503, "provider_unavailable"], timeout: [503, "provider_timeout"], aborted: [499, "cancelled"] } as const;
        const [status, code] = mapped[err.kind];
        return apiError(status, code, err.message);
      }
      if (err instanceof ZodError || err instanceof SyntaxError) return apiError(400, "bad_request", "Invalid request.");
      console.error("[api] unhandled error", err instanceof Error ? err.message : err);
      return apiError(500, "internal", "Something went wrong.");
    }
  };
}
