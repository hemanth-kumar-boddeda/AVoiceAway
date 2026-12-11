import { isIP } from "node:net";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { AppError } from "@/server/errors";
import { ProviderError } from "@/server/providers/types";
import { laneCookie, laneOfRequest, SESSION_COOKIE, sessionCookieOptions, type Lane } from "@/server/auth/cookies";
import { resolveSession, SESSION_TTL_DAYS, type Role, type SessionUser } from "@/server/auth/sessions";
import { isPresenterRequest } from "@/server/presenter";
import { withSpeechTier } from "@/server/voice/budget";
import { log, routeLabel } from "@/server/log";

const SLOW_MS = 3000;

/** `lane` is the screen's own role lane (see cookies.ts); without one, the plain session cookie is used. */
export async function currentUser(lane?: Lane): Promise<SessionUser | null> {
  const jar = await cookies();
  return resolveSession((lane && jar.get(laneCookie(lane))?.value) || jar.get(SESSION_COOKIE)?.value);
}

export function sessionFromRequest(req: NextRequest) {
  const lane = laneOfRequest(req.nextUrl.pathname, req.headers.get("referer"));
  return resolveSession((lane && req.cookies.get(laneCookie(lane))?.value) || req.cookies.get(SESSION_COOKIE)?.value);
}

export function isHttps(req: NextRequest) {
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

/**
 * Where the client's IP address for per-network rate limits comes from: CLIENT_IP_SOURCE, chosen by whoever knows the proxy.
 *  - `none` (default, and for any value that does not parse): no request header is trusted and every request shares one bucket.
 *    Safe against spoofing; per-network limits then act as one global limit, and the global caps still hold.
 *  - `xff:<n>` (n = 1..5): the n-th X-Forwarded-For entry counted from the RIGHT. Proxies append what they saw to the right, so
 *    with n trusted proxies in front of the app, entry n from the right is the address the outermost trusted proxy saw; anything
 *    to its left can be written by the client. Use only after checking how many entries the host's proxies append.
 *  - `header:<name>`: one header that the trusted edge always overwrites (for example cf-connecting-ip behind Cloudflare only).
 * The leftmost X-Forwarded-For entry and X-Real-IP are never trusted on their own: clients can set both. A value that is not a
 * valid IP address counts as "unknown".
 */
export type ClientIpSource = { kind: "none" } | { kind: "xff"; hops: number } | { kind: "header"; name: string };

export function clientIpSource(env: Record<string, string | undefined> = process.env): ClientIpSource {
  const raw = env.CLIENT_IP_SOURCE?.trim().toLowerCase() ?? "";
  const xff = /^xff:([1-5])$/.exec(raw);
  if (xff) return { kind: "xff", hops: Number(xff[1]) };
  const header = /^header:([a-z0-9-]{1,64})$/.exec(raw);
  if (header && header[1] !== "x-forwarded-for") return { kind: "header", name: header[1] };
  return { kind: "none" };
}

const validIp = (v: string | undefined | null) => {
  const ip = v?.trim().toLowerCase() ?? "";
  return ip && ip.length <= 45 && isIP(ip) ? ip : "unknown";
};

export function clientIpFrom(headers: Pick<Headers, "get">, source: ClientIpSource): string {
  if (source.kind === "header") return validIp(headers.get(source.name));
  if (source.kind === "xff") {
    // Several X-Forwarded-For headers arrive joined with ", " by Headers.get, in order, which keeps the right-to-left count valid.
    const hops = (headers.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return hops.length >= source.hops ? validIp(hops[hops.length - source.hops]) : "unknown";
  }
  return "unknown";
}

export function clientIp(req: NextRequest) {
  return clientIpFrom(req.headers, clientIpSource());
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
    const started = Date.now();
    const where = () => ({ method: req.method, route: routeLabel(req.nextUrl.pathname), ms: Date.now() - started });
    try {
      if (req.method !== "GET" && req.method !== "HEAD") assertSameOrigin(req);
      // Speech in this request is charged to the presenter reservation only with a valid presenter cookie; otherwise public.
      const res = await withSpeechTier(isPresenterRequest(req) ? "presenter" : "public", () => handler(req, ctx));
      if (Date.now() - started > SLOW_MS) log.info("api.slow", { ...where(), status: res.status });
      return res;
    } catch (err) {
      if (err instanceof AppError) {
        if (err.status === 429) log.warn("api.limited", { ...where(), code: err.code });
        return apiError(err.status, err.code, err.message);
      }
      if (err instanceof ProviderError) {
        log.warn("api.provider_error", { ...where(), kind: err.kind });
        // 503, not 502 or 504: tunnels and CDNs (Cloudflare) replace a 502/504 body with their own page, which hid the real reason.
        const mapped = { not_configured: [503, "provider_not_configured"], rejected: [503, "provider_rejected"], unavailable: [503, "provider_unavailable"], timeout: [503, "provider_timeout"], aborted: [499, "cancelled"] } as const;
        const [status, code] = mapped[err.kind];
        return apiError(status, code, err.message);
      }
      if (err instanceof ZodError || err instanceof SyntaxError) return apiError(400, "bad_request", "Invalid request.");
      log.error("api.error", { ...where(), status: 500, err });
      return apiError(500, "internal", "Something went wrong.");
    }
  };
}
