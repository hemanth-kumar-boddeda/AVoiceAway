import { and, asc, eq, gt, inArray, max, desc } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { requireRole, type SessionUser } from "@/server/auth/sessions";
import { getSharing, getWithheld, isWithheld, reportWithheld, requireCareRecordAccess, turnTimes, type Sharing } from "@/server/consent";
import { AppError } from "@/server/errors";
import { currentProviderStatus } from "@/server/env";
import { selectLlm } from "@/server/providers";
import { elderLabel, UNNAMED_ELDER, UNSET_ELDER_NAME } from "@/server/demo";
import { displayName, loadMedications } from "./medications";
import { addDays, localDate, SLOTS, type Slot } from "./time";

/**
 * The caregiver's view of one day, built only from stored records the elder agreed to share. It is not a transcript:
 * it carries medicine reports (with corrections), short wellness labels and a grounded summary written by templates,
 * never by a model, so it cannot invent a condition, a feeling or an assurance.
 */
export const DASHBOARD_NOTE =
  "Everything here is what the elder told AVoiceAway. It is not checked. \"No report yet\" does not mean a dose was missed, and nothing here can tell you whether they are safe or well.";

export type SlotState = "reported_taken" | "reported_not_taken" | "no_report";
export type HistoryEntry = { status: "taken" | "not_taken"; reportedAt: string; timeText: string; replacedAt: string | null; replacedTimeText: string | null };
export type MedicationSlot = { slot: Slot; dueTime: string; state: SlotState; reportedAt: string | null; timeText: string | null; history: HistoryEntry[] };
export type MedicationDay = { id: string; name: string; fullName: string; slots: MedicationSlot[] };
export type WellnessItem = { id: string; kind: "symptom" | "mood" | "meal" | "sleep" | "activity"; label: string; at: string; timeText: string };

export type Dashboard = {
  version: number;
  serverTime: string;
  timeZone: string;
  date: string;
  today: string;
  elderName: string;
  sharing: Sharing;
  medications: MedicationDay[] | null; // null: the elder has chosen not to share medicine reports
  wellness: WellnessItem[] | null; // null: the elder has chosen not to share wellness notes
  summary: string[];
  newSince: number;
  lastConversationAt: string | null;
  assistantConfigured: boolean;
  note: string;
};

const MED_EVENTS = ["care.medication_reported", "care.medication_changed"];
const WELLNESS_EVENTS = ["care.wellness_noted"];

const clock = (at: Date, timeZone: string) => new Intl.DateTimeFormat("en-IN", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(at).replace(/\s+/g, " ").toLowerCase();
const firstName = (full: string) => full.replace(/\s*\([^)]*\)\s*$/, "").trim().split(/\s+/)[0] || "They";

/** The latest event number in a household's care feed. Clients compare it to know whether anything changed. */
export async function getFeedVersion(householdId: string): Promise<number> {
  const [row] = await getDb().select({ v: max(schema.careEvents.id) }).from(schema.careEvents).where(eq(schema.careEvents.householdId, householdId));
  return row?.v ?? 0;
}

const SLOT_WORD: Record<Slot, string> = { morning: "morning", afternoon: "afternoon", evening: "evening", night: "night" };
const dayWord = (date: string, today: string) => (date === today ? "today" : date === addDays(today, -1) ? "yesterday" : date);

/** Plain, grounded sentences. No pronouns for the elder, no feelings, no assurances. Exported for tests. */
export function buildSummary(input: { name: string; date: string; today: string; medications: MedicationDay[] | null; wellness: WellnessItem[] | null }): string[] {
  const { name, date, today, medications, wellness } = input;
  const day = dayWord(date, today);
  const out: string[] = [];
  if (medications === null) out.push("Medicine reports are not being shared with family.");
  else {
    for (const m of medications) {
      const told: string[] = [];
      for (const s of m.slots) {
        if (s.state === "reported_taken") told.push(`took it in the ${SLOT_WORD[s.slot]} (${s.timeText})`);
        else if (s.state === "reported_not_taken") told.push(`did not take it in the ${SLOT_WORD[s.slot]} (${s.timeText})`);
      }
      if (told.length) out.push(`${name} said they ${told.join(" and ")} for the ${m.name}.`);
      for (const s of m.slots) {
        const first = s.history[0];
        if (first && s.state !== "no_report") {
          const was = first.status === "taken" ? "taken" : "not taken";
          const now = s.state === "reported_taken" ? "taken" : "not taken";
          out.push(`The ${m.name} report for the ${SLOT_WORD[s.slot]} was corrected: first ${was} (${first.timeText}), then ${now} (${s.timeText}).`);
        }
      }
    }
    const missing = medications.flatMap((m) => m.slots.filter((s) => s.state === "no_report").map((s) => `${m.name} (${SLOT_WORD[s.slot]})`));
    if (missing.length) out.push(`No report ${day} for: ${missing.join(", ")}.`);
  }
  if (wellness === null) out.push("Wellness notes are not being shared with family.");
  else if (wellness.length) {
    const group = (kind: WellnessItem["kind"]) => wellness.filter((w) => w.kind === kind).map((w) => w.label);
    const parts: [string, string[]][] = [["Symptoms mentioned", group("symptom")], ["Mood mentioned", group("mood")], ["Meals mentioned", group("meal")], ["Sleep mentioned", group("sleep")], ["Activities mentioned", group("activity")]];
    for (const [title, labels] of parts) if (labels.length) out.push(`${title}: ${labels.join("; ")}.`);
  }
  const anyReport = (medications ?? []).some((m) => m.slots.some((s) => s.state !== "no_report")) || (wellness ?? []).length > 0;
  if (!anyReport && medications !== null && wellness !== null) out.unshift(`Nothing has been reported ${day}.`);
  out.push(`This is only what ${name} told AVoiceAway. It is not checked, and it cannot tell you whether they are safe or well.`);
  return out;
}

export async function getDashboard(actor: SessionUser, opts: { date?: string } = {}, now = new Date()): Promise<Dashboard> {
  requireRole(actor, "caregiver");
  await requireCareRecordAccess(actor);
  const db = getDb();
  const household = await db.query.households.findFirst({ where: (h, { eq }) => eq(h.id, actor.householdId) });
  const elder = await db.query.users.findFirst({ where: (u, { and, eq }) => and(eq(u.householdId, actor.householdId), eq(u.role, "elder")) });
  if (!household || !elder) throw new AppError(404, "not_found", "Household not found.");
  const timeZone = household.timezone;
  const today = localDate(now, timeZone);
  const date = opts.date ?? today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || date < addDays(today, -6)) throw new AppError(400, "bad_request", "Choose today or one of the last six days.");
  const sharing = await getSharing(actor.householdId);
  const withheld = await getWithheld(actor.householdId);
  const label = elderLabel(elder);
  const name = label === UNNAMED_ELDER || label === UNSET_ELDER_NAME ? UNNAMED_ELDER : firstName(label);

  let medications: MedicationDay[] | null = null;
  if (sharing.medication) {
    const meds = await loadMedications(db, actor.householdId, elder.id);
    const dues = await db
      .select({ medicationId: schema.medicationSlots.medicationId, slot: schema.medicationSlots.slot, dueTime: schema.medicationSlots.dueTime })
      .from(schema.medicationSlots)
      .where(inArray(schema.medicationSlots.medicationId, meds.map((m) => m.id).concat("00000000-0000-0000-0000-000000000000")));
    const r = schema.medicationReports;
    const allReports = (await db.select().from(r).where(and(eq(r.householdId, actor.householdId), eq(r.elderId, elder.id), eq(r.localDate, date))).orderBy(asc(r.reportedAt)));
    const written = await turnTimes(allReports.map((x) => x.turnId));
    const reports = allReports.filter((x) => !reportWithheld(x.reportedAt, x.turnId ? written.get(x.turnId) : undefined, withheld.medication));
    const byId = new Map(reports.map((x) => [x.id, x]));
    medications = meds.map((m) => ({
      id: m.id,
      name: displayName(m),
      fullName: m.name,
      slots: SLOTS.filter((s) => m.slots.includes(s)).map((slot) => {
        const mine = reports.filter((x) => x.medicationId === m.id && x.slot === slot);
        const current = mine.find((x) => x.supersededBy === null) ?? null;
        const history = mine
          .filter((x) => x.supersededBy !== null)
          .map((x) => {
            const by = byId.get(x.supersededBy!);
            return { status: x.status, reportedAt: x.reportedAt.toISOString(), timeText: clock(x.reportedAt, timeZone), replacedAt: by ? by.reportedAt.toISOString() : null, replacedTimeText: by ? clock(by.reportedAt, timeZone) : null };
          });
        const due = dues.find((d) => d.medicationId === m.id && d.slot === slot)?.dueTime.slice(0, 5) ?? "";
        return {
          slot,
          dueTime: due,
          state: (current ? (current.status === "taken" ? "reported_taken" : "reported_not_taken") : "no_report") as SlotState,
          reportedAt: current ? current.reportedAt.toISOString() : null,
          timeText: current ? clock(current.reportedAt, timeZone) : null,
          history,
        };
      }),
    }));
  }

  let wellness: WellnessItem[] | null = null;
  if (sharing.wellness) {
    const w = schema.wellnessEvents;
    const rows = (await db.select().from(w).where(and(eq(w.householdId, actor.householdId), eq(w.elderId, elder.id), eq(w.localDate, date))).orderBy(asc(w.createdAt))).filter((x) => !isWithheld(x.createdAt, withheld.wellness));
    wellness = rows.map((x) => ({ id: x.id, kind: x.kind, label: x.label, at: x.createdAt.toISOString(), timeText: clock(x.createdAt, timeZone) }));
  }

  const version = await getFeedVersion(actor.householdId);
  const [cursor] = await db.select().from(schema.eventCursors).where(eq(schema.eventCursors.userId, actor.userId));
  const visibleTypes = [...(sharing.medication ? MED_EVENTS : []), ...(sharing.wellness ? WELLNESS_EVENTS : [])];
  const e = schema.careEvents;
  const freshRows = visibleTypes.length
    ? await db.select({ type: e.type, at: e.createdAt }).from(e).where(and(eq(e.householdId, actor.householdId), gt(e.id, cursor?.lastSeenEventId ?? 0), inArray(e.type, visibleTypes)))
    : [];
  const fresh = { n: freshRows.filter((x) => !isWithheld(x.at, MED_EVENTS.includes(x.type) ? withheld.medication : withheld.wellness)).length };
  // "Last talked": only a conversation that happened while sharing was on (when it happened is itself private during a withdrawal).
  const talks = await db.select({ at: e.createdAt }).from(e).where(and(eq(e.householdId, actor.householdId), eq(e.type, "voice.turn"))).orderBy(desc(e.id)).limit(50);
  const last = talks.find((x) => !isWithheld(x.at, withheld.all));
  const providers = currentProviderStatus();

  return {
    version,
    serverTime: now.toISOString(),
    timeZone,
    date,
    today,
    elderName: label,
    sharing,
    medications,
    wellness,
    summary: buildSummary({ name, date, today, medications, wellness }),
    newSince: Number(fresh?.n ?? 0),
    lastConversationAt: last ? last.at.toISOString() : null,
    assistantConfigured: providers.sarvam.configured && Boolean(selectLlm().provider),
    note: DASHBOARD_NOTE,
  };
}

/** Records that this caregiver has looked up to the current end of the feed (never moves backwards). */
export async function markSeen(actor: SessionUser): Promise<{ lastSeenEventId: number }> {
  requireRole(actor, "caregiver");
  await requireCareRecordAccess(actor);
  const version = await getFeedVersion(actor.householdId);
  await getDb()
    .insert(schema.eventCursors)
    .values({ userId: actor.userId, householdId: actor.householdId, lastSeenEventId: version })
    .onConflictDoUpdate({ target: schema.eventCursors.userId, set: { lastSeenEventId: version, updatedAt: new Date() } });
  return { lastSeenEventId: version };
}
