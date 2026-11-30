export const SESSION_COOKIE = "avoiceaway_session";

/** Secure is set only when the request arrived over HTTPS, so http://localhost works in development. */
export function sessionCookieOptions({ secure, maxAgeSeconds }: { secure: boolean; maxAgeSeconds: number }) {
  return { httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: maxAgeSeconds };
}

/**
 * Role lanes. A browser can hold one elder session and one caregiver session of the SAME synthetic household at once (the
 * three-panel presentation does this in one tab). Each session also gets a role-named cookie, and a request reads the cookie of
 * the lane it belongs to: elder screens and voice routes use the elder session, caregiver screens and care routes use the
 * caregiver session. Every request is still authenticated as exactly one session and still passes the same role checks; the plain
 * cookie keeps working for single-device use, so nothing changes there.
 */
export type Lane = "elder" | "caregiver";
export const laneCookie = (lane: Lane) => `${SESSION_COOKIE}_${lane}`;

const ELDER_PREFIXES = ["/elder", "/experience", "/api/experience", "/api/voice", "/api/elder"];
const CAREGIVER_PREFIXES = ["/caregiver"];
const under = (path: string, prefixes: string[]) => prefixes.some((p) => path === p || path.startsWith(`${p}/`));

export function laneOfPath(path: string): Lane | null {
  if (under(path, ELDER_PREFIXES)) return "elder";
  if (under(path, CAREGIVER_PREFIXES)) return "caregiver";
  return null;
}

/** The lane of a request: its own path if it belongs to one, else the page that made it (same-origin Referer). */
export function laneOfRequest(pathname: string, referer: string | null): Lane | null {
  const own = laneOfPath(pathname);
  if (own) return own;
  if (!pathname.startsWith("/api/") || !referer) return null;
  try {
    return laneOfPath(new URL(referer).pathname);
  } catch {
    return null;
  }
}
