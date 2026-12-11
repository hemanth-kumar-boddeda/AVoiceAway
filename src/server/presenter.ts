import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { getDb, schema, type Db } from "@/server/db";
import type { Tx } from "@/server/auth/sessions";

/**
 * Presenter access: the one person running the live demonstration. It unlocks two things and nothing else:
 *  - speech is charged to the presenter reservation, which public visitors cannot spend (voice/budget.ts);
 *  - households the presenter starts may place real phone calls, to verified numbers only (alerts/service.ts).
 *
 * The secret is PRESENTER_TOKEN (server-side only, at least 32 characters; shorter or unset turns presenter access off). It is
 * typed once on /presenter and exchanged for an httpOnly cookie that holds an expiry and an HMAC of it, never the secret itself.
 * There is no public route that hands out presenter status; changing PRESENTER_TOKEN signs every presenter out.
 */
export const PRESENTER_COOKIE = "avoiceaway_presenter";
export const PRESENTER_SESSION_SECONDS = 12 * 60 * 60;
const MIN_TOKEN_LENGTH = 32;

type Env = Record<string, string | undefined>;

export function presenterSecret(env: Env = process.env): string | null {
  const t = env.PRESENTER_TOKEN?.trim();
  return t && t.length >= MIN_TOKEN_LENGTH ? t : null;
}

export const presenterConfigured = (env: Env = process.env) => presenterSecret(env) !== null;

const sha = (s: string) => createHash("sha256").update(s).digest();

/** Constant-time comparison of what was typed with the configured secret (hashed first, so lengths never leak). */
export function presenterTokenMatches(candidate: unknown, env: Env = process.env): boolean {
  const secret = presenterSecret(env);
  if (!secret || typeof candidate !== "string" || candidate.length === 0 || candidate.length > 512) return false;
  return timingSafeEqual(sha(candidate), sha(secret));
}

const sign = (secret: string, exp: number) => createHmac("sha256", secret).update(`avoiceaway.presenter.v1.${exp}`).digest("base64url");

/** Cookie value: `<expiry epoch seconds>.<hmac>`. */
export function issuePresenterCookie(now = Date.now(), env: Env = process.env): string | null {
  const secret = presenterSecret(env);
  if (!secret) return null;
  const exp = Math.floor(now / 1000) + PRESENTER_SESSION_SECONDS;
  return `${exp}.${sign(secret, exp)}`;
}

export function verifyPresenterCookie(value: string | undefined | null, now = Date.now(), env: Env = process.env): boolean {
  const secret = presenterSecret(env);
  if (!secret || !value) return false;
  const m = /^(\d{9,11})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!m) return false;
  const exp = Number(m[1]);
  const nowS = Math.floor(now / 1000);
  // Expired, or claims a lifetime longer than this server ever issues: refuse both.
  if (exp <= nowS || exp > nowS + PRESENTER_SESSION_SECONDS + 60) return false;
  const want = Buffer.from(sign(secret, exp));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got);
}

export function isPresenterRequest(req: Pick<NextRequest, "cookies">, env: Env = process.env): boolean {
  return verifyPresenterCookie(req.cookies.get(PRESENTER_COOKIE)?.value, Date.now(), env);
}

// ── households the presenter started ─────────────────────────────────────────────────────────────────────────────
/** Marks a household as started by the presenter. Only called from routes that have verified the presenter cookie. */
export async function markPresenterHousehold(householdId: string, db: Db | Tx = getDb()) {
  await db.update(schema.households).set({ presenterAuthorizedAt: new Date() }).where(eq(schema.households.id, householdId));
}

/** True only for a household the presenter started, and only while presenter access is configured on this server. */
export async function isPresenterHousehold(householdId: string, db: Db | Tx = getDb(), env: Env = process.env): Promise<boolean> {
  if (!presenterConfigured(env)) return false;
  const [h] = await db.select({ id: schema.households.id }).from(schema.households).where(and(eq(schema.households.id, householdId), isNotNull(schema.households.presenterAuthorizedAt)));
  return Boolean(h);
}
