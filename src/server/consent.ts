import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { requireRole, type SessionUser } from "@/server/auth/sessions";

export const CARE_SHARING_CONSENT = {
  kind: "share_care_records_with_caregivers",
  textVersion: "2026-11-27.v1",
  text:
    "Saathi will share what you tell it about your medicines and how you feel with the family caregivers " +
    "paired to this household. Saathi does not record or store your voice. You can stop sharing at any time.",
} as const;

export async function hasActiveConsent(householdId: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: schema.consents.id })
    .from(schema.consents)
    .where(
      and(
        eq(schema.consents.householdId, householdId),
        eq(schema.consents.kind, CARE_SHARING_CONSENT.kind),
        isNull(schema.consents.revokedAt),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/** Only the elder grants or withdraws. Idempotent: granting twice keeps one active row. */
export async function setConsent(actor: SessionUser, granted: boolean) {
  requireRole(actor, "elder");
  await getDb().transaction(async (tx) => {
    if (granted) {
      const inserted = await tx
        .insert(schema.consents)
        .values({
          householdId: actor.householdId,
          elderId: actor.userId,
          kind: CARE_SHARING_CONSENT.kind,
          textVersion: CARE_SHARING_CONSENT.textVersion,
        })
        .onConflictDoNothing()
        .returning({ id: schema.consents.id });
      if (inserted.length === 0) return;
    } else {
      const revoked = await tx
        .update(schema.consents)
        .set({ revokedAt: sql`now()` })
        .where(
          and(
            eq(schema.consents.elderId, actor.userId),
            eq(schema.consents.kind, CARE_SHARING_CONSENT.kind),
            isNull(schema.consents.revokedAt),
          ),
        )
        .returning({ id: schema.consents.id });
      if (revoked.length === 0) return;
    }
    await appendCareEvent(tx, {
      householdId: actor.householdId,
      actorUserId: actor.userId,
      type: granted ? "consent.granted" : "consent.revoked",
      payload: { kind: CARE_SHARING_CONSENT.kind, textVersion: CARE_SHARING_CONSENT.textVersion },
    });
  });
}

/** Gate for every private care record read. Elders read their own; caregivers need active consent. */
export async function requireCareRecordAccess(actor: SessionUser) {
  requireRole(actor, "elder", "caregiver");
  if (actor.role === "caregiver" && !(await hasActiveConsent(actor.householdId))) {
    throw new AppError(403, "consent_required", "Waiting for the elder's consent to share care records.");
  }
}
