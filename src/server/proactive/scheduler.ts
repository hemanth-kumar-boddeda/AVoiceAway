import { and, asc, desc, eq, gt, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { asLanguage, prompts } from "@/server/alerts/messages";
import type { SessionUser } from "@/server/auth/sessions";
import { requireRole } from "@/server/auth/sessions";
import { loadMedications } from "@/server/care/medications";
import { localDate, localHourMinute, SLOTS, type Slot } from "@/server/care/time";
import { getSharing } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { addressWord, getPersona } from "@/server/voice/persona";

/**
 * AVoiceAway speaks first: a reminder at each scheduled medicine time and one wellness check-in a day. This runs from the
 * scheduler tick, so it happens with every browser closed. What it does NOT do: the words reach the elder only when the
 * elder's device is open (there is no push channel yet), and the system says so: a prompt is "shown" only when a device
 * fetched it, and if nothing answers in time the family is told "no response", never "missed".
 */
export const PROACTIVE = {
  /** A reminder is only created if its time passed less than this long ago (no backfilling a whole day after downtime). */
  medicineWindowMs: 2 * 3_600_000,
  /** How long after the reminder with no reply before the family is told. */
  medicineGraceMs: 45 * 60_000,
  checkinHour: 10,
  checkinWindowMs: 3 * 3_600_000,
  checkinGraceMs: 90 * 60_000,
} as const;

/** The UTC instant at which the clock in `timeZone` reads `ymd hh:mm`. */
export function zonedInstant(ymd: string, hhmm: string, timeZone: string): Date {
  const [y, mo, d] = ymd.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" });
  const part = (t: number, k: string) => Number(fmt.formatToParts(new Date(t)).find((p) => p.type === k)!.value);
  const asLocal = Date.UTC(part(guess, "year"), part(guess, "month") - 1, part(guess, "day"), part(guess, "hour"), part(guess, "minute"));
  return new Date(guess - (asLocal - guess));
}

// ── the elder's own switch ───────────────────────────────────────────────────────────────────────────────────────
const OFF = "proactive_off";
export async function proactiveEnabled(elderId: string): Promise<boolean> {
  const [row] = await getDb().select({ id: schema.consents.id }).from(schema.consents).where(and(eq(schema.consents.elderId, elderId), eq(schema.consents.kind, OFF), isNull(schema.consents.revokedAt))).limit(1);
  return !row;
}
export async function setProactiveEnabled(actor: SessionUser, enabled: boolean): Promise<void> {
  requireRole(actor, "elder");
  const db = getDb();
  if (enabled) await db.update(schema.consents).set({ revokedAt: sql`now()` }).where(and(eq(schema.consents.elderId, actor.userId), eq(schema.consents.kind, OFF), isNull(schema.consents.revokedAt)));
  else await db.insert(schema.consents).values({ householdId: actor.householdId, elderId: actor.userId, kind: OFF, textVersion: "2026-11-28.v1" }).onConflictDoNothing();
  await appendCareEvent(db, { householdId: actor.householdId, actorUserId: actor.userId, type: "consent.proactive_changed", payload: { enabled } });
}

// ── creating prompts ─────────────────────────────────────────────────────────────────────────────────────────────
async function createPrompt(p: { householdId: string; elderId: string; kind: "medicine_reminder" | "wellness_checkin"; slot?: Slot; localDate: string; dueAt: Date; text: string; language: string; dedupeKey: string }): Promise<boolean> {
  return getDb().transaction(async (tx) => {
    // The dedupe key makes a second tick, or a second instance, create nothing.
    const [row] = await tx.insert(schema.proactivePrompts).values({ householdId: p.householdId, elderId: p.elderId, kind: p.kind, slot: p.slot, localDate: p.localDate, dueAt: p.dueAt, dedupeKey: p.dedupeKey }).onConflictDoNothing().returning({ id: schema.proactivePrompts.id });
    if (!row) return false;
    const [turn] = await tx.insert(schema.conversationTurns).values({ householdId: p.householdId, elderId: p.elderId, role: "assistant", text: p.text, language: p.language, mode: "ask", emotion: "warm" }).returning({ id: schema.conversationTurns.id });
    await tx.update(schema.proactivePrompts).set({ turnId: turn.id }).where(eq(schema.proactivePrompts.id, row.id));
    return true;
  });
}

export async function materializePrompts(now = new Date()): Promise<{ created: number }> {
  const db = getDb();
  const homes = await db
    .select({ id: schema.households.id, tz: schema.households.timezone, elderId: schema.users.id, language: schema.users.preferredLanguage })
    .from(schema.households)
    .innerJoin(schema.users, and(eq(schema.users.householdId, schema.households.id), eq(schema.users.role, "elder")))
    .where(or(isNull(schema.households.expiresAt), gt(schema.households.expiresAt, now)));
  let created = 0;
  for (const h of homes) {
    if (!(await proactiveEnabled(h.elderId))) continue;
    const date = localDate(now, h.tz);
    const language = asLanguage(h.language);
    const persona = await getPersona(h.elderId);
    const addr = addressWord(persona.address);

    // Medicine reminders: one per scheduled time of day, naming what the family scheduled for it.
    const meds = await loadMedications(db, h.id, h.elderId);
    const due = await db.select({ medicationId: schema.medicationSlots.medicationId, slot: schema.medicationSlots.slot, dueTime: schema.medicationSlots.dueTime }).from(schema.medicationSlots).where(inArray(schema.medicationSlots.medicationId, meds.map((m) => m.id).concat("00000000-0000-0000-0000-000000000000")));
    for (const slot of SLOTS) {
      const here = due.filter((d) => d.slot === slot);
      if (!here.length) continue;
      const dueAt = zonedInstant(date, here.map((d) => d.dueTime.slice(0, 5)).sort()[0], h.tz);
      if (now < dueAt || now.getTime() - dueAt.getTime() > PROACTIVE.medicineWindowMs) continue;
      const r = schema.medicationReports;
      const reported = await db.select({ medicationId: r.medicationId }).from(r).where(and(eq(r.elderId, h.elderId), eq(r.localDate, date), eq(r.slot, slot), isNull(r.supersededBy)));
      const waiting = here.filter((d) => !reported.some((x) => x.medicationId === d.medicationId));
      if (!waiting.length) continue; // already told us about every one
      const names = waiting.map((d) => meds.find((m) => m.id === d.medicationId)).filter((m): m is NonNullable<typeof m> => Boolean(m)).map((m) => m.aliases[0] ?? m.name.replace(/\s*\([^)]*\)\s*$/, "").trim());
      if (await createPrompt({ householdId: h.id, elderId: h.elderId, kind: "medicine_reminder", slot, localDate: date, dueAt, text: prompts.medicineReminder(language, names, addr), language, dedupeKey: `med:${h.elderId}:${date}:${slot}` })) created++;
    }

    // One wellness check-in a day.
    const checkAt = zonedInstant(date, `${String(PROACTIVE.checkinHour).padStart(2, "0")}:00`, h.tz);
    if (now >= checkAt && now.getTime() - checkAt.getTime() <= PROACTIVE.checkinWindowMs) {
      const hour = localHourMinute(now, h.tz).hour;
      if (await createPrompt({ householdId: h.id, elderId: h.elderId, kind: "wellness_checkin", localDate: date, dueAt: checkAt, text: prompts.wellnessCheckin(language, hour, addr), language, dedupeKey: `checkin:${h.elderId}:${date}` })) created++;
    }
  }
  return { created };
}

// ── what happened to them ────────────────────────────────────────────────────────────────────────────────────────
/** Marks answered prompts, and tells the family about the ones nobody answered. "No response" is not "missed", and the message says so. */
export async function settlePrompts(now = new Date()): Promise<{ answered: number; unanswered: number }> {
  const db = getDb();
  const open = await db.select().from(schema.proactivePrompts).where(inArray(schema.proactivePrompts.state, ["scheduled", "shown"])).orderBy(asc(schema.proactivePrompts.dueAt));
  const out = { answered: 0, unanswered: 0 };
  for (const p of open) {
    const [reply] = await db.select({ at: schema.conversationTurns.createdAt }).from(schema.conversationTurns).where(and(eq(schema.conversationTurns.elderId, p.elderId), eq(schema.conversationTurns.role, "elder"), gte(schema.conversationTurns.createdAt, p.dueAt))).orderBy(asc(schema.conversationTurns.createdAt)).limit(1);
    if (reply) {
      await db.update(schema.proactivePrompts).set({ state: "answered", answeredAt: reply.at }).where(eq(schema.proactivePrompts.id, p.id));
      out.answered++;
      continue;
    }
    const grace = p.kind === "medicine_reminder" ? PROACTIVE.medicineGraceMs : PROACTIVE.checkinGraceMs;
    if (now.getTime() - p.dueAt.getTime() < grace) continue;
    await db.transaction(async (tx) => {
      const [claimed] = await tx.update(schema.proactivePrompts).set({ state: "unanswered", unansweredAt: now }).where(and(eq(schema.proactivePrompts.id, p.id), inArray(schema.proactivePrompts.state, ["scheduled", "shown"]))).returning({ id: schema.proactivePrompts.id });
      if (!claimed) return;
      out.unanswered++;
      const sharing = await getSharing(p.householdId);
      const allowed = sharing.active && (p.kind === "medicine_reminder" ? sharing.medication : sharing.wellness);
      const people = allowed ? await tx.select({ id: schema.users.id, phone: schema.users.phone }).from(schema.users).where(and(eq(schema.users.householdId, p.householdId), eq(schema.users.role, "caregiver"))) : [];
      for (const c of people) {
        for (const channel of c.phone ? (["in_app", "sms"] as const) : (["in_app"] as const)) {
          await tx.insert(schema.notifications).values({ householdId: p.householdId, promptId: p.id, recipientUserId: c.id, kind: "no_response", channel, dedupeKey: `prompt:${p.id}:${c.id}:${channel}`, createdAt: now }).onConflictDoNothing();
        }
      }
      await appendCareEvent(tx, { householdId: p.householdId, type: "prompt.unanswered", payload: { promptId: p.id, kind: p.kind, shown: p.shownAt !== null, notified: people.length } });
    });
  }
  return out;
}

// ── what the elder's device reads ────────────────────────────────────────────────────────────────────────────────
export type DuePrompt = { id: string; turnId: string; kind: string; text: string; dueAt: string };

/** Prompts waiting for this elder. Only a device that fetched them can make them "shown". */
export async function duePrompts(actor: SessionUser, now = new Date()): Promise<DuePrompt[]> {
  requireRole(actor, "elder");
  const rows = await getDb()
    .select({ id: schema.proactivePrompts.id, turnId: schema.proactivePrompts.turnId, kind: schema.proactivePrompts.kind, dueAt: schema.proactivePrompts.dueAt, text: schema.conversationTurns.text })
    .from(schema.proactivePrompts)
    .innerJoin(schema.conversationTurns, eq(schema.conversationTurns.id, schema.proactivePrompts.turnId))
    .where(and(eq(schema.proactivePrompts.elderId, actor.userId), eq(schema.proactivePrompts.householdId, actor.householdId), inArray(schema.proactivePrompts.state, ["scheduled", "shown"]), gt(schema.proactivePrompts.dueAt, new Date(now.getTime() - 6 * 3_600_000))))
    .orderBy(desc(schema.proactivePrompts.dueAt))
    .limit(3);
  return rows.map((r) => ({ id: r.id, turnId: r.turnId!, kind: r.kind, text: r.text, dueAt: r.dueAt.toISOString() }));
}

export async function markPromptShown(actor: SessionUser, promptId: string, now = new Date()): Promise<void> {
  requireRole(actor, "elder");
  const p = schema.proactivePrompts;
  const rows = await getDb().update(p).set({ state: "shown", shownAt: now }).where(and(eq(p.id, promptId), eq(p.elderId, actor.userId), eq(p.state, "scheduled"))).returning({ id: p.id });
  if (!rows.length) {
    const [exists] = await getDb().select({ id: p.id }).from(p).where(and(eq(p.id, promptId), eq(p.elderId, actor.userId)));
    if (!exists) throw new AppError(404, "not_found", "Not found.");
  }
}
