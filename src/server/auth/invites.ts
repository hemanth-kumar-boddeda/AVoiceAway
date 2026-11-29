import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { createSession, requireRole, type Role, type SessionUser } from "./sessions";
import { hashToken, newInviteCode, normalizeInviteCode } from "./tokens";

export const INVITE_TTL_MINUTES = 15;

const invalid = () => new AppError(400, "invite_invalid", "This code is not valid. It may be expired or already used.");

export async function createInvite(actor: SessionUser, role: Role) {
  requireRole(actor, "caregiver");
  const code = newInviteCode();
  const expiresAt = new Date(Date.now() + INVITE_TTL_MINUTES * 60_000);
  await getDb().transaction(async (tx) => {
    await tx.insert(schema.invites).values({
      householdId: actor.householdId,
      role,
      codeHash: hashToken(normalizeInviteCode(code)!),
      createdBy: actor.userId,
      expiresAt,
    });
    await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "invite.created", payload: { role } });
  });
  return { code, role, expiresAt };
}

/**
 * Atomic single use: the conditional UPDATE claims the invite; a concurrent second
 * redemption matches zero rows. Everything rolls back together if a later step fails.
 */
export async function redeemInvite(input: { code: string; deviceLabel: string; displayName?: string }) {
  const normalized = normalizeInviteCode(input.code);
  if (!normalized) throw invalid();
  const displayName = input.displayName?.trim().slice(0, 60);

  return getDb().transaction(async (tx) => {
    const [invite] = await tx
      .update(schema.invites)
      .set({ usedAt: sql`now()` })
      .where(
        and(
          eq(schema.invites.codeHash, hashToken(normalized)),
          isNull(schema.invites.usedAt),
          gt(schema.invites.expiresAt, sql`now()`),
        ),
      )
      .returning();
    if (!invite) throw invalid();

    let userId: string;
    if (invite.role === "elder") {
      const elder = await tx.query.users.findFirst({
        where: (u, { and, eq }) => and(eq(u.householdId, invite.householdId), eq(u.role, "elder")),
      });
      if (!elder) throw invalid();
      userId = elder.id;
    } else {
      if (!displayName) throw new AppError(400, "display_name_required", "Please enter your name.");
      const [created] = await tx
        .insert(schema.users)
        .values({ householdId: invite.householdId, role: "caregiver", displayName })
        .returning({ id: schema.users.id });
      userId = created.id;
    }

    const session = await createSession(tx, {
      userId,
      householdId: invite.householdId,
      role: invite.role,
      deviceLabel: input.deviceLabel,
    });
    await tx.update(schema.invites).set({ usedBySession: session.sessionId }).where(eq(schema.invites.id, invite.id));
    await appendCareEvent(tx, {
      householdId: invite.householdId,
      actorUserId: userId,
      type: "device.paired",
      // Who made the invite is recorded: an elder session minted by a caregiver is a known limit of invite pairing (no identity check), so it must be traceable.
      payload: { role: invite.role, sessionId: session.sessionId, invitedBy: invite.createdBy },
    });
    return { ...session, role: invite.role };
  });
}
