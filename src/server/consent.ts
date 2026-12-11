import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { requireRole, type SessionUser, type Tx } from "@/server/auth/sessions";

// Wording must match what the system does: raw audio is never stored, but transcripts ARE stored (conversation_turns) and sent to
// outside services. Do not describe audio and transcripts as handled the same way.
export const CARE_SHARING_CONSENT = {
  kind: "share_care_records_with_caregivers",
  textVersion: "2026-12-05.v3",
  text:
    "AVoiceAway will share what you tell it about your medicines and how you feel with the family caregivers " +
    "paired to this household. You can stop sharing at any time. How your words are handled: your voice is sent to an outside " +
    "speech service to be turned into text, and AVoiceAway does not keep the recording. The text of what you say, and " +
    "AVoiceAway's replies, are saved in this household's record and sent to an outside AI service so it can understand and " +
    "reply; replies are turned into speech by an outside speech service.",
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

// ── Records made while sharing was off stay private ─────────────────────────────────────────────────────────────
// Reads used to check only the CURRENT consent state, so withdrawing and later restoring sharing exposed everything noted in
// between. A caregiver may see a record only if sharing (and that kind) was on when it was made.
export type Window = { from: number; to: number };
export type Withheld = { medication: Window[]; wellness: Window[]; /** Only the master switch: when nothing at all was shared (used for "when did they last talk"). */ all: Window[] };
type ConsentRow = { kind: string; grantedAt: Date; revokedAt: Date | null };

/** Pure: the periods when a kind was NOT shared: before the first grant, between a revoke and the next grant, and while hidden. */
export function withheldWindows(rows: ConsentRow[], category: SharingCategory | null): Window[] {
  const t = (d: Date | null) => (d ? d.getTime() : Infinity);
  const master = rows.filter((r) => r.kind === CARE_SHARING_CONSENT.kind).sort((a, b) => +a.grantedAt - +b.grantedAt);
  const out: Window[] = [];
  let cursor = -Infinity;
  for (const r of master) {
    if (t(r.grantedAt) > cursor) out.push({ from: cursor, to: t(r.grantedAt) });
    cursor = Math.max(cursor, t(r.revokedAt));
  }
  if (cursor !== Infinity) out.push({ from: cursor, to: Infinity });
  if (category) for (const r of rows) if (r.kind === hideKind(category)) out.push({ from: t(r.grantedAt), to: t(r.revokedAt) });
  return out;
}

export const isWithheld = (at: Date, windows: Window[]) => windows.some((w) => at.getTime() >= w.from && at.getTime() < w.to);

export async function getWithheld(householdId: string): Promise<Withheld> {
  const rows = await getDb()
    .select({ kind: schema.consents.kind, grantedAt: schema.consents.grantedAt, revokedAt: schema.consents.revokedAt })
    .from(schema.consents)
    .where(eq(schema.consents.householdId, householdId));
  return { medication: withheldWindows(rows, "medication"), wellness: withheldWindows(rows, "wellness"), all: withheldWindows(rows, null) };
}

/**
 * A medicine report is "said" at one time and written when the person confirms it. It is shared only if BOTH moments were inside a
 * sharing period: a report said before a withdrawal but confirmed during it must not appear after sharing is restored.
 */
export const reportWithheld = (saidAt: Date, writtenAt: Date | undefined, windows: Window[]) => isWithheld(saidAt, windows) || (writtenAt !== undefined && isWithheld(writtenAt, windows));

/** When each confirming turn was stored (database clock). Reports without a turn fall back to their own time only. */
export async function turnTimes(turnIds: (string | null)[]): Promise<Map<string, Date>> {
  const ids = [...new Set(turnIds.filter((x): x is string => Boolean(x)))];
  if (!ids.length) return new Map();
  const rows = await getDb().select({ id: schema.conversationTurns.id, at: schema.conversationTurns.createdAt }).from(schema.conversationTurns).where(inArray(schema.conversationTurns.id, ids));
  return new Map(rows.map((r) => [r.id, r.at]));
}
