export const SESSION_COOKIE = "saathi_session";

/** Secure is set only when the request arrived over HTTPS, so http://localhost works in development. */
export function sessionCookieOptions({ secure, maxAgeSeconds }: { secure: boolean; maxAgeSeconds: number }) {
  return { httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: maxAgeSeconds };
}
