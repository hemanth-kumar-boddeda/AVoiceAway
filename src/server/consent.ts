import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { requireRole, type SessionUser, type Tx } from "@/server/auth/sessions";

export const CARE_SHARING_CONSENT = {
  kind: "share_care_records_with_caregivers",
  textVersion: "2026-11-29.v2",
  text:
    "AVoiceAway will share what you tell it about your medicines and how you feel with the family caregivers " +
    "paired to this household. AVoiceAway does not record or store your voice. You can stop sharing at any time.",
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
  await getDb().transaction((tx) => applyConsent(tx, actor, granted));
}

/** The same change inside a transaction someone else owns (spoken setup grants sharing together with the turn that records it). */
export async function applyConsent(tx: Tx, actor: SessionUser, granted: boolean) {
  requireRole(actor, "elder");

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
    payload: { kind: CARE_SHARING_CONSENT.kind, textVersion: CARE_SHARING_CONSENT.textVersion, sessionId: actor.sessionId },
  });
}

/** Gate for every private care record read. Elders read their own; caregivers need active consent. */
export async function requireCareRecordAccess(actor: SessionUser) {
  requireRole(actor, "elder", "caregiver");
  if (actor.role === "caregiver" && !(await hasActiveConsent(actor.householdId))) {
    throw new AppError(403, "consent_required", "Waiting for the elder's consent to share care records.");
  }
}

// ── What the elder shares, by kind of information ───────────────────────────────────────────────────────────────
// The master consent above allows sharing at all. Under it the elder can hide a whole kind of information from family.
// A hide is stored as an active consent row of kind "hide:<category>" (revoked = shared again), so it needs no new table.
export const SHARING_CATEGORIES = ["medication", "wellness"] as const;
export type SharingCategory = (typeof SHARING_CATEGORIES)[number];
const hideKind = (c: SharingCategory) => `hide:${c}`;

export type Sharing = { active: boolean; medication: boolean; wellness: boolean };

export async function getSharing(householdId: string): Promise<Sharing> {
  const active = await hasActiveConsent(householdId);
  const rows = await getDb()
    .select({ kind: schema.consents.kind })
    .from(schema.consents)
    .where(and(eq(schema.consents.householdId, householdId), isNull(schema.consents.revokedAt)));
  const hidden = new Set(rows.map((r) => r.kind));
  return { active, medication: !hidden.has(hideKind("medication")), wellness: !hidden.has(hideKind("wellness")) };
}

/** Only the elder chooses. Idempotent. Every change is written to the care feed so open dashboards update. */
export async function setSharingCategory(actor: SessionUser, category: SharingCategory, shared: boolean) {
  requireRole(actor, "elder");
  await getDb().transaction(async (tx) => {
    let changed = false;
    if (!shared) {
      const inserted = await tx
        .insert(schema.consents)
        .values({ householdId: actor.householdId, elderId: actor.userId, kind: hideKind(category), textVersion: CARE_SHARING_CONSENT.textVersion })
        .onConflictDoNothing()
        .returning({ id: schema.consents.id });
      changed = inserted.length > 0;
    } else {
      const revoked = await tx
        .update(schema.consents)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(schema.consents.elderId, actor.userId), eq(schema.consents.kind, hideKind(category)), isNull(schema.consents.revokedAt)))
        .returning({ id: schema.consents.id });
      changed = revoked.length > 0;
    }
    if (changed) await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "consent.sharing_changed", payload: { category, shared } });
  });
}
