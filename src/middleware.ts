import { NextResponse, type NextRequest } from "next/server";

/**
 * Optional access gate for temporary public tunnels (physical-phone testing). Off unless ACCESS_GATE_TOKEN is set, so it changes
 * nothing for local runs, tests or a normal deployment. When on, a request needs the secret link once (`?k=<token>`), which sets
 * an httpOnly cookie; every other request without that cookie gets a bare 401. It protects nothing else: sessions, consent and
 * rate limits still apply behind it.
 */
const COOKIE = "avoiceaway_gate";

const TWILIO_CALLBACKS = new Set(["/api/telephony/twiml", "/api/telephony/gather", "/api/telephony/status", "/api/telephony/audio"]);

export function middleware(req: NextRequest) {
  const token = process.env.ACCESS_GATE_TOKEN?.trim();
  if (!token) {
    // Public judge mode (PUBLIC_DEMO=1, set only by scripts/public-demo.mjs): no key, but the operational and telephony routes do not exist
    // for the public. Everything else still needs its own session, and only synthetic households can be created (real ones are forced off).
    // Twilio's four callbacks stay reachable so an authorized family call can work on a public deployment: each one refuses an
    // unsigned or untokened request on its own (403). Every other telephony route stays hidden.
    if (process.env.PUBLIC_DEMO === "1" && /^\/api\/(internal|providers|telephony)(\/|$)/.test(req.nextUrl.pathname) && !TWILIO_CALLBACKS.has(req.nextUrl.pathname)) return new NextResponse("Not found", { status: 404, headers: { "cache-control": "no-store" } });
    return NextResponse.next();
  }
  // Twilio cannot carry the cookie. These three routes authenticate themselves (per-call HMAC token and/or Twilio signature, 403 otherwise).
  if (TWILIO_CALLBACKS.has(req.nextUrl.pathname)) return NextResponse.next();
  if (req.cookies.get(COOKIE)?.value === token) return NextResponse.next();
  if (req.nextUrl.searchParams.get("k") === token) {
    const clean = req.nextUrl.clone();
    clean.searchParams.delete("k");
    // Redirect to the public origin (a tunnel reaches this server over plain http, with the real host and scheme in x-forwarded-*).
    const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
    const res = NextResponse.redirect(new URL(clean.pathname + clean.search, `${proto}://${host}`));
    res.headers.set("cache-control", "no-store");
    res.cookies.set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: proto === "https", path: "/", maxAge: 60 * 60 * 12 });
    return res;
  }
  return new NextResponse("Access restricted", { status: 401, headers: { "cache-control": "no-store" } });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline.html|icons/).*)"] };
