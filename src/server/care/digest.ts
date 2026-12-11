import { and, asc, eq, gte, isNull } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { getSharing, getWithheld, isWithheld, reportWithheld, requireCareRecordAccess, turnTimes } from "@/server/consent";
import type { SessionUser } from "@/server/auth/sessions";
import { displayName, loadMedications } from "./medications";
import { addDays, localDate } from "./time";

export const DIGEST_NOTE =
  "Everything here is what the elder told AVoiceAway. It is not verified, and a missing entry does not mean a missed dose.";

/**
 * A short, consent-gated summary for caregivers: medicine reports and wellness notes, grouped by day. It never
 * includes conversations, the elder's exact words or audio. Elders can read their own; caregivers need active consent.
 */
export async function getCareDigest(actor: SessionUser, days = 3, now = new Date()) {
  await requireCareRecordAccess(actor);
  const db = getDb();
  const household = await db.query.households.findFirst({ where: (h, { eq }) => eq(h.id, actor.householdId) });
  const timeZone = household?.timezone ?? "Asia/Kolkata";
  const span = Math.min(Math.max(Math.trunc(days) || 3, 1), 14);
  const today = localDate(now, timeZone);
  const since = addDays(today, -(span - 1));
  const elder = await db.query.users.findFirst({ where: (u, { and, eq }) => and(eq(u.householdId, actor.householdId), eq(u.role, "elder")) });
  const meds = elder ? await loadMedications(db, actor.householdId, elder.id) : [];
  const names = new Map(meds.map((m) => [m.id, displayName(m)]));

  const r = schema.medicationReports;
  const reports = await db
    .select({ medicationId: r.medicationId, slot: r.slot, status: r.status, localDate: r.localDate, reportedAt: r.reportedAt, turnId: r.turnId })
    .from(r)
    .where(and(eq(r.householdId, actor.householdId), gte(r.localDate, since), isNull(r.supersededBy)))
    .orderBy(asc(r.reportedAt));
  const w = schema.wellnessEvents;
  const wellness = await db
    .select({ kind: w.kind, label: w.label, localDate: w.localDate, createdAt: w.createdAt })
    .from(w)
    .where(and(eq(w.householdId, actor.householdId), gte(w.localDate, since)))
    .orderBy(asc(w.createdAt));

  // A caregiver sees only the kinds of information the elder chose to share; the elder sees everything of their own.
  const sharing = await getSharing(actor.householdId);
  const withheld = actor.role === "elder" ? { medication: [], wellness: [], all: [] } : await getWithheld(actor.householdId);
  const written = await turnTimes(reports.map((x) => x.turnId));
  const showMeds = actor.role === "elder" || sharing.medication;
  const showWellness = actor.role === "elder" || sharing.wellness;
  const out = [];
  for (let i = 0; i < span; i++) {
    const date = addDays(today, -i);
    out.push({
      date,
      medications: !showMeds ? [] : reports.filter((x) => x.localDate === date && !reportWithheld(x.reportedAt, x.turnId ? written.get(x.turnId) : undefined, withheld.medication)).map((x) => ({ medication: names.get(x.medicationId) ?? "a medicine", slot: x.slot, status: x.status, reportedAt: x.reportedAt.toISOString(), basis: "elder_self_report" as const })),
      wellness: !showWellness ? [] : wellness.filter((x) => x.localDate === date && !isWithheld(x.createdAt, withheld.wellness)).map((x) => ({ kind: x.kind, label: x.label })),
    });
  }
  return { householdId: actor.householdId, timeZone, note: DIGEST_NOTE, days: out };
}
