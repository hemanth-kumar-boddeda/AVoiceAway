import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { requireRole, type SessionUser } from "@/server/auth/sessions";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { displayName, loadMedications } from "./medications";
import { localDate, localHourMinute, SLOTS, type Slot } from "./time";

/**
 * "My Day": the elder's own view of today, built only from records that already exist (the medicine schedule, what the
 * elder said they took, and wellbeing notes). Plain database reads: no model, no provider, no cost. It never says "missed":
 * a slot with no report is just "not told yet", and one still ahead is "later".
 */
export type DaySlot = { medication: string; slot: Slot; dueTime: string; state: "reported_taken" | "reported_not_taken" | "later" | "not_told_yet" };
export type MyDay = { date: string; timeZone: string; slots: DaySlot[]; feeling: CheckinChoice | null };

export const CHECKINS = {
  good: { kind: "mood", label: "feeling good" },
  tired: { kind: "mood", label: "feeling tired" },
  unwell: { kind: "symptom", label: "not feeling well" },
} as const;
export type CheckinChoice = keyof typeof CHECKINS;
export const isCheckinChoice = (v: unknown): v is CheckinChoice => typeof v === "string" && Object.hasOwn(CHECKINS, v);

async function elderTimeZone(actor: SessionUser) {
  requireRole(actor, "elder");
  const household = await getDb().query.households.findFirst({ where: (h, { eq }) => eq(h.id, actor.householdId) });
  if (!household) throw new AppError(404, "not_found", "Household not found.");
  return household.timezone;
}

export async function getMyDay(actor: SessionUser, now = new Date()): Promise<MyDay> {
  const timeZone = await elderTimeZone(actor);
  const db = getDb();
  const date = localDate(now, timeZone);
  const { hour, minute } = localHourMinute(now, timeZone);
  const nowHm = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const meds = await loadMedications(db, actor.householdId, actor.userId);
  const dues = await db
    .select({ medicationId: schema.medicationSlots.medicationId, slot: schema.medicationSlots.slot, dueTime: schema.medicationSlots.dueTime })
    .from(schema.medicationSlots)
    .where(inArray(schema.medicationSlots.medicationId, meds.map((m) => m.id).concat("00000000-0000-0000-0000-000000000000")));
  const r = schema.medicationReports;
  const reports = await db
    .select({ medicationId: r.medicationId, slot: r.slot, status: r.status })
    .from(r)
    .where(and(eq(r.householdId, actor.householdId), eq(r.elderId, actor.userId), eq(r.localDate, date), isNull(r.supersededBy)));
  const slots: DaySlot[] = [];
  for (const m of meds) {
    for (const slot of SLOTS.filter((s) => m.slots.includes(s))) {
      const dueTime = dues.find((d) => d.medicationId === m.id && d.slot === slot)?.dueTime.slice(0, 5) ?? "";
      const said = reports.find((x) => x.medicationId === m.id && x.slot === slot);
      const state: DaySlot["state"] = said ? (said.status === "taken" ? "reported_taken" : "reported_not_taken") : dueTime && dueTime > nowHm ? "later" : "not_told_yet";
      slots.push({ medication: displayName(m), slot, dueTime, state });
    }
  }
  slots.sort((a, b) => a.dueTime.localeCompare(b.dueTime) || a.medication.localeCompare(b.medication));

  const w = schema.wellnessEvents;
  const mine = await db.select({ label: w.label }).from(w).where(and(eq(w.householdId, actor.householdId), eq(w.elderId, actor.userId), eq(w.localDate, date))).orderBy(asc(w.createdAt));
  const choices = Object.keys(CHECKINS) as CheckinChoice[];
  const feeling = [...mine].reverse().map((x) => choices.find((k) => CHECKINS[k].label === x.label)).find(Boolean) ?? null;
  return { date, timeZone, slots, feeling };
}

/**
 * An optional wellbeing tap. The elder's own tap is the confirmation, so it is written directly, once per feeling per day.
 * It stores only a fixed label (no words, no audio), and tells the family nothing beyond what the elder tapped.
 */
export async function recordCheckin(actor: SessionUser, choice: CheckinChoice, now = new Date()): Promise<{ recorded: boolean }> {
  const timeZone = await elderTimeZone(actor);
  const date = localDate(now, timeZone);
  const { kind, label } = CHECKINS[choice];
  return getDb().transaction(async (tx) => {
    const w = schema.wellnessEvents;
    const [same] = await tx.select({ id: w.id }).from(w).where(and(eq(w.householdId, actor.householdId), eq(w.elderId, actor.userId), eq(w.localDate, date), eq(w.label, label))).limit(1);
    if (same) return { recorded: false };
    await tx.insert(w).values({ householdId: actor.householdId, elderId: actor.userId, kind, label, elderWords: "(tapped on My Day)", localDate: date });
    await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "care.wellness_noted", payload: { kind } });
    return { recorded: true };
  });
}
