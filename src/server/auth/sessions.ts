import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { getDb, schema, type Db } from "@/server/db";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { hashToken, newSessionToken } from "./tokens";

export type Role = "elder" | "caregiver";

export type SessionUser = {
  sessionId: string;
  userId: string;
  householdId: string;
  role: Role;
  displayName: string;
};

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const SESSION_TTL_DAYS: Record<Role, number> = { caregiver: 30, elder: 90 };

export async function createSession(
  tx: Db | Tx,
  input: { userId: string; householdId: string; role: Role; deviceLabel: string },
) {
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS[input.role] * 86_400_000);
  const [row] = await tx
    .insert(schema.deviceSessions)
    .values({
      userId: input.userId,
      householdId: input.householdId,
      tokenHash: hashToken(token),
      deviceLabel: input.deviceLabel.slice(0, 80),
      expiresAt,
    })
    .returning({ id: schema.deviceSessions.id });
  return { token, sessionId: row.id, expiresAt };
}

/** Returns null for unknown, revoked, expired, or expired-demo-household sessions. */
export async function resolveSession(token: string | undefined | null): Promise<SessionUser | null> {
  if (!token) return null;
  const { deviceSessions: s, users: u, households: h } = schema;
  const [row] = await getDb()
    .select({
      sessionId: s.id,
      userId: u.id,
      householdId: u.householdId,
      role: u.role,
      displayName: u.displayName,
    })
    .from(s)
    .innerJoin(u, eq(u.id, s.userId))
    .innerJoin(h, eq(h.id, u.householdId))
    .where(
      and(
        eq(s.tokenHash, hashToken(token)),
        isNull(s.revokedAt),
        gt(s.expiresAt, sql`now()`),
        or(isNull(h.expiresAt), gt(h.expiresAt, sql`now()`)),
      ),
    )
    .limit(1);
  return row ?? null;
}

export function requireRole(user: SessionUser | null, ...roles: Role[]): SessionUser {
  if (!user) throw new AppError(401, "unauthenticated", "Please pair this device first.");
  if (!roles.includes(user.role)) throw new AppError(403, "forbidden", "This action is not allowed for your role.");
  return user;
}

/** Caregivers see every device in their own household. */
export async function listDevices(actor: SessionUser) {
  requireRole(actor, "caregiver");
  const { deviceSessions: s, users: u } = schema;
  return getDb()
    .select({
      sessionId: s.id,
      householdId: s.householdId,
      deviceLabel: s.deviceLabel,
      role: u.role,
      displayName: u.displayName,
      preferredName: u.preferredName,
      onboardedAt: u.onboardedAt,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      revokedAt: s.revokedAt,
    })
    .from(s)
    .innerJoin(u, eq(u.id, s.userId))
    .where(eq(s.householdId, actor.householdId))
    .orderBy(s.createdAt);
}

/** Caregivers may revoke any device in their household; elders only their own session. */
export async function revokeSession(actor: SessionUser, sessionId: string) {
  if (actor.role === "elder" && sessionId !== actor.sessionId) {
    throw new AppError(403, "forbidden", "You can only sign out this device.");
  }
  const db = getDb();
  await db.transaction(async (tx) => {
    const [row] = await tx
      .update(schema.deviceSessions)
      .set({ revokedAt: sql`coalesce(${schema.deviceSessions.revokedAt}, now())` })
      .where(and(eq(schema.deviceSessions.id, sessionId), eq(schema.deviceSessions.householdId, actor.householdId)))
      .returning({ id: schema.deviceSessions.id });
    // Same response for "not yours" and "does not exist": no cross-household probing.
    if (!row) throw new AppError(404, "not_found", "Device not found.");
    await appendCareEvent(tx, {
      householdId: actor.householdId,
      actorUserId: actor.userId,
      type: "device.revoked",
      payload: { sessionId },
    });
  });
}
