import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Db } from "@/server/db";
import { schema } from "@/server/db";
import type { Tx } from "@/server/auth/sessions";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import type { Emotion } from "@/server/providers/types";
import type { VoiceLanguage } from "@/server/voice/language";
import type { Mode } from "@/server/voice/reply-contract";
import type { CareIntent } from "./intent";
import { displayName, loadMedications, matchMedication, namedInOrder, namesThisMedication, type Med } from "./medications";
import { phrases, slotWord, when } from "./phrases";
import { addDays, localDate, localHourMinute, slotForHour, SLOTS, spokenClock, type Slot } from "./time";

/**
 * Turns a validated proposal into either a spoken answer FROM THE RECORDS, a question, or a write that happens only
 * inside the turn's transaction. Rules this file keeps:
 * - A medicine report is written only after the person says yes to a question that names the medicine, day, time of
 *   day and what will be written. Until then it is a pending proposal, not a care record.
 * - Everything is "reported by the elder". There is no verified state anywhere, and a missing report is never "missed".
 * - Every read and write is scoped by household and elder.
 */
export type CareOutcome = {
  kind: "confirmation_needed" | "recorded" | "changed" | "declined" | "answered" | "clarify" | "noted" | "duplicate" | "ignored" | "advice_declined";
  detail?: Record<string, unknown>;
};
export type CarePlan = {
  reply?: { text: string; mode: Mode; emotion: Emotion };
  outcome: CareOutcome;
  /** Runs inside the same transaction that stores the turn, after it. Writes nothing before that. */
  apply?: (tx: Tx, ctx: { turnId: string }) => Promise<void>;
  /** Added after the model's own reply once the write has been made. */
  appendNote?: string;
};

type Ctx = { db: Db | Tx; householdId: string; elderId: string; timeZone: string; now: Date; language: VoiceLanguage; transcript: string; /** Elder's chosen form of address, used in the fixed confirmation sentences. */ address?: string };
type Status = "taken" | "not_taken";
type Payload = { medicationId: string; name: string; slot: Slot; localDate: string; status: Status; supersedes: string | null; excerpt: string; /** When the person said it (the proposal), not when they confirmed. */ reportedAt: string };
export type PendingRow = { id: string; kind: string; payload: Payload; expiresAt: Date };

export const PENDING_MINUTES = 10;
const say = (text: string, mode: Mode = "continue", emotion: Emotion = "warm") => ({ text, mode, emotion });
const clarify = (text: string, detail?: Record<string, unknown>): CarePlan => ({ reply: say(text, "ask"), outcome: { kind: "clarify", detail } });
const excerptOf = (s: string) => s.trim().replace(/\s+/g, " ").slice(0, 160);

/** The open proposal waiting for a yes or no, if it has not expired. */
export async function getOpenPending(db: Db | Tx, elderId: string, now: Date): Promise<PendingRow | null> {
  const [row] = await db
    .select()
    .from(schema.pendingCareActions)
    .where(and(eq(schema.pendingCareActions.elderId, elderId), eq(schema.pendingCareActions.state, "pending")))
    .limit(1);
  return row && row.expiresAt > now ? { id: row.id, kind: row.kind, payload: row.payload as Payload, expiresAt: row.expiresAt } : null;
}

/** The conversation moved on (or the proposal timed out): the proposal is closed and nothing was recorded. */
export const expireOpenPending = (tx: Tx, elderId: string) =>
  tx.update(schema.pendingCareActions).set({ state: "expired", resolvedAt: sql`now()` }).where(and(eq(schema.pendingCareActions.elderId, elderId), eq(schema.pendingCareActions.state, "pending")));

async function activeReport(db: Db | Tx, c: Ctx, medicationId: string, date: string, slot: Slot) {
  const r = schema.medicationReports;
  const [row] = await db
    .select({ id: r.id, status: r.status })
    .from(r)
    .where(and(eq(r.householdId, c.householdId), eq(r.elderId, c.elderId), eq(r.medicationId, medicationId), eq(r.localDate, date), eq(r.slot, slot), isNull(r.supersededBy)))
    .limit(1);
  return row ?? null;
}

// ── confirmation of a pending proposal ───────────────────────────────────────────────────────────────────────────
export async function planConfirmation(c: Ctx, pending: PendingRow, answer: "yes" | "no"): Promise<CarePlan> {
  const l = c.language;
  const p = pending.payload;
  if (answer === "no") {
    return {
      reply: say(phrases.declined(l), "continue", "soft"),
      outcome: { kind: "declined" },
      apply: async (tx) => {
        await tx.update(schema.pendingCareActions).set({ state: "declined", resolvedAt: sql`now()` }).where(and(eq(schema.pendingCareActions.id, pending.id), eq(schema.pendingCareActions.state, "pending")));
      },
    };
  }
  const meds = await loadMedications(c.db, c.householdId, c.elderId);
  if (!meds.some((m) => m.id === p.medicationId)) {
    return { reply: say(phrases.declined(l), "continue", "soft"), outcome: { kind: "ignored", detail: { reason: "medicine_gone" } }, apply: async (tx) => void (await expireOpenPending(tx, c.elderId)) };
  }
  const changing = p.supersedes !== null;
  return {
    reply: say(changing ? phrases.changed(l, c.address) : phrases.recorded(l, c.address)),
    outcome: { kind: changing ? "changed" : "recorded", detail: { medicationId: p.medicationId, slot: p.slot, localDate: p.localDate, status: p.status } },
    apply: async (tx, { turnId }) => {
      const claimed = await tx
        .update(schema.pendingCareActions)
        .set({ state: "confirmed", resolvedAt: sql`now()` })
        .where(and(eq(schema.pendingCareActions.id, pending.id), eq(schema.pendingCareActions.state, "pending")))
        .returning({ id: schema.pendingCareActions.id });
      if (claimed.length === 0) throw new AppError(409, "conflict", "That was already handled. Please ask again.");
      const reportId = randomUUID();
      if (p.supersedes) {
        const old = await tx
          .update(schema.medicationReports)
          .set({ supersededBy: reportId })
          .where(and(eq(schema.medicationReports.id, p.supersedes), eq(schema.medicationReports.elderId, c.elderId), isNull(schema.medicationReports.supersededBy)))
          .returning({ id: schema.medicationReports.id });
        if (old.length === 0) throw new AppError(409, "conflict", "That record changed just now. Please ask again.");
      }
      const inserted = await tx
        .insert(schema.medicationReports)
        .values({ id: reportId, householdId: c.householdId, elderId: c.elderId, medicationId: p.medicationId, slot: p.slot, localDate: p.localDate, status: p.status, source: "elder_voice", reportedAt: new Date(p.reportedAt), turnId, excerpt: p.excerpt })
        .onConflictDoNothing()
        .returning({ id: schema.medicationReports.id });
      if (inserted.length === 0) throw new AppError(409, "conflict", "That was just recorded already. Please ask again.");
      // Ids and states only: never the words.
      await appendCareEvent(tx, { householdId: c.householdId, actorUserId: c.elderId, type: changing ? "care.medication_changed" : "care.medication_reported", payload: { reportId, medicationId: p.medicationId, slot: p.slot, localDate: p.localDate, status: p.status } });
    },
  };
}

// ── a new care proposal from the model ───────────────────────────────────────────────────────────────────────────
function chooseSlot(med: Med, said: Slot | null | undefined, now: Date, tz: string, day: "today" | "yesterday"): Slot | null {
  if (said) return med.slots.includes(said) ? said : null;
  if (med.slots.length === 1) return med.slots[0];
  if (day === "today") {
    const current = slotForHour(localHourMinute(now, tz).hour);
    if (med.slots.includes(current)) return current;
  }
  return null;
}

// The model may guess a time of day; only a time of day the PERSON said counts as her own.
const SLOT_WORDS = /ఉదయం|మధ్యాహ్నం|సాయంత్రం|రాత్రి|\b(?:morning|afternoon|evening|night|noon)\b|सुबह|दोपहर|शाम|रात/iu;
const NOW_WORDS = /ఇప్పుడే?|ఇప్పుడు|\bnow\b|ippudu|अभी/iu;

export async function planCare(c: Ctx, care: CareIntent | null, clarifyStatus = false): Promise<CarePlan | null> {
  const l = c.language;
  if (clarifyStatus) return clarify(phrases.clarifyStatus(l), { reason: "status" });
  if (!care) return null;
  const meds = await loadMedications(c.db, c.householdId, c.elderId);
  if (care.action === "report_wellness") return planWellness(c, [care]);

  if (meds.length === 0) return { reply: say(phrases.noMedicines(l)), outcome: { kind: "clarify", detail: { reason: "no_medicines" } } };
  const today = localDate(c.now, c.timeZone);

  if (care.action === "query_medication") {
    const m = care.medication ? matchMedication(meds, care.medication, c.transcript) : null;
    if (m && !m.med && m.reason === "ambiguous") return clarify(phrases.askWhich(l, m.candidates.map(displayName)), { reason: "which_medicine" });
    const picked = m?.med ? [m.med] : meds;
    const range = care.range ?? "today";
    const dates = range === "recent" ? [today, addDays(today, -1), addDays(today, -2)] : range === "yesterday" ? [addDays(today, -1)] : [today];
    const r = schema.medicationReports;
    const rows = await c.db
      .select({ medicationId: r.medicationId, slot: r.slot, localDate: r.localDate, status: r.status, reportedAt: r.reportedAt })
      .from(r)
      .where(and(eq(r.householdId, c.householdId), eq(r.elderId, c.elderId), inArray(r.medicationId, picked.map((x) => x.id)), inArray(r.localDate, dates), isNull(r.supersededBy)));
    const nowSlot = SLOTS.indexOf(slotForHour(localHourMinute(c.now, c.timeZone).hour));
    const lines: { t: string; none: boolean }[] = [];
    for (const date of dates) {
      for (const med of picked) {
        for (const slot of med.slots) {
          if (care.slot && care.slot !== slot) continue;
          const found = rows.find((x) => x.medicationId === med.id && x.localDate === date && x.slot === slot);
          // Today: skip a time of day that has not come yet, unless something was already reported for it.
          if (!found && date === today && SLOTS.indexOf(slot) > nowSlot) continue;
          const day = date === today ? "today" : "yesterday";
          const w = date === addDays(today, -2) ? `${slotWord(l, slot)}` : when(l, day, slot);
          if (found?.status === "taken") {
            const clock = spokenClock(found.reportedAt, c.timeZone);
            lines.push({ t: phrases.heardTaken(l, displayName(med), w, clock.text), none: false });
          } else if (found?.status === "not_taken") lines.push({ t: phrases.heardNotTaken(l, displayName(med), w), none: false });
          else lines.push({ t: phrases.heardNothing(l, displayName(med), w), none: true });
        }
      }
    }
    const shown = lines.slice(0, 4);
    const text = shown.length ? `${shown.map((x) => x.t).join(" ")}${shown.some((x) => x.none) ? ` ${phrases.noNoteMeansNothing(l)}` : ""}` : phrases.nothingYet(l);
    return { reply: say(text), outcome: { kind: "answered", detail: { dates, lines: shown.length } } };
  }

  if (care.action === "report_medication" && care.status) {
    let m = matchMedication(meds, care.medication, c.transcript);
    // With several medicines, a report is written only for a medicine the person named in her own words (a name, an alias or a
    // distinctive word of one, such as "BP"): if only the model inferred which one ("I took that tablet", or a name in words not on
    // the list), ask instead of accepting its guess. Reading history may still use the model's hint (it writes nothing).
    // Two or more medicines named in one sentence, all taken: confirm the first she said and tell her the rest come next. Nothing is written until her yes.
    let rest: string[] = [];
    if (!m.med && m.reason === "ambiguous" && care.status === "taken") {
      const named = namedInOrder(m.candidates, c.transcript);
      if (named.length >= 2 && named.length === m.candidates.length) {
        rest = named.slice(1).map(displayName);
        m = { med: named[0] };
      }
    }
    if (m.med && meds.length > 1 && !namesThisMedication(m.med, c.transcript)) m = { med: null, reason: "none", candidates: meds };
    // "I took my tablet" with exactly one medicine on the list: no need to ask which. It is still confirmed by name before anything is written.
    if (!m.med && m.reason === "none" && meds.length === 1) m = { med: meds[0] };
    if (!m.med) return clarify(phrases.askWhichTaken(l, m.candidates.map(displayName), c.address), { reason: "which_medicine" });
    const med = m.med;
    const day = care.day ?? "today";
    const date = day === "today" ? today : addDays(today, -1);
    // "I'm taking it NOW" while the family's list puts this medicine at another time of day: say what the list says, write nothing.
    const nowSlot = slotForHour(localHourMinute(c.now, c.timeZone).hour);
    if (care.status === "taken" && day === "today" && !SLOT_WORDS.test(c.transcript.normalize("NFC")) && NOW_WORDS.test(c.transcript.normalize("NFC")) && med.slots.length > 0 && !med.slots.includes(nowSlot)) {
      const others = meds.filter((o) => o.id !== med.id && o.slots.includes(nowSlot)).map(displayName);
      return { reply: say(phrases.wrongTime(l, displayName(med), med.slots, nowSlot, others), "continue"), outcome: { kind: "answered", detail: { reason: "wrong_time", medicationId: med.id } } };
    }
    const slot = chooseSlot(med, care.slot, c.now, c.timeZone, day);
    if (!slot) return clarify(phrases.askSlot(l, displayName(med), med.slots), { reason: "which_slot" });
    const existing = await activeReport(c.db, c, med.id, date, slot);
    if (existing?.status === care.status) return { reply: say(rest.length ? `${phrases.already(l, care.status)} ${phrases.thenAbout(l, rest)}` : phrases.already(l, care.status)), outcome: { kind: "duplicate", detail: { medicationId: med.id, slot, localDate: date } } };
    const payload: Payload = { medicationId: med.id, name: displayName(med), slot, localDate: date, status: care.status, supersedes: existing?.id ?? null, excerpt: excerptOf(c.transcript), reportedAt: c.now.toISOString() };
    const w = when(l, day, slot);
    const base = existing ? phrases.confirmChange(l, displayName(med), existing.status, w) : phrases.confirm(l, displayName(med), care.status, w);
    const text = rest.length ? `${base} ${phrases.thenAbout(l, rest)}` : base;
    return {
      reply: say(text, "ask"),
      outcome: { kind: "confirmation_needed", detail: { medicationId: med.id, slot, localDate: date, status: care.status, change: Boolean(existing) } },
      apply: async (tx) => {
        await expireOpenPending(tx, c.elderId);
        await tx.insert(schema.pendingCareActions).values({ householdId: c.householdId, elderId: c.elderId, kind: "medication_report", payload, expiresAt: new Date(c.now.getTime() + PENDING_MINUTES * 60_000) });
      },
    };
  }
  return null;
}

// ── wellness: what the elder says about symptoms, mood, meals, sleep, activity ───────────────────────────────────
/** Up to three short notes from one message (for example a meal and a bad night). Duplicates of today's notes are skipped. */
export async function planWellness(c: Ctx, notes: CareIntent[]): Promise<CarePlan | null> {
  const date = localDate(c.now, c.timeZone);
  const w = schema.wellnessEvents;
  const fresh: { kind: NonNullable<CareIntent["kind"]>; label: string }[] = [];
  for (const n of notes) {
    if (fresh.length === 3) break; // cap on kept notes; repeats of an earlier note must not use up a place
    const label = n.label?.replace(/[[]<>*_`]/g, "").trim().slice(0, 80);
    if (!n.kind || !label || fresh.some((f) => f.kind === n.kind && f.label === label)) continue;
    const [dup] = await c.db.select({ id: w.id }).from(w).where(and(eq(w.householdId, c.householdId), eq(w.elderId, c.elderId), eq(w.kind, n.kind), eq(w.label, label), eq(w.localDate, date))).limit(1);
    if (!dup) fresh.push({ kind: n.kind, label });
  }
  if (fresh.length === 0) return notes.length ? { outcome: { kind: "duplicate", detail: { kind: notes[0].kind } } } : null;
  return {
    outcome: { kind: "noted", detail: { kinds: fresh.map((f) => f.kind) } },
    // Only symptoms get a spoken "noted"; meals, sleep and activity are recorded quietly so AVoiceAway does not sound like a form.
    appendNote: fresh.some((f) => f.kind === "symptom") ? phrases.noted(c.language) : undefined,
    apply: async (tx, { turnId }) => {
      for (const f of fresh) {
        const inserted = await tx
          .insert(schema.wellnessEvents)
          .values({ householdId: c.householdId, elderId: c.elderId, kind: f.kind, label: f.label, elderWords: excerptOf(c.transcript), localDate: date, turnId })
          .onConflictDoNothing()
          .returning({ id: schema.wellnessEvents.id });
        if (inserted.length) await appendCareEvent(tx, { householdId: c.householdId, actorUserId: c.elderId, type: "care.wellness_noted", payload: { kind: f.kind } });
      }
    },
  };
}

// ── what the model is told it knows ──────────────────────────────────────────────────────────────────────────────
/** The medicine list and a few recorded facts, for the prompt. Reported by the elder, never verified. */
export async function loadCareContext(db: Db | Tx, c: { householdId: string; elderId: string; timeZone: string; now: Date }) {
  const meds = await loadMedications(db, c.householdId, c.elderId);
  const today = localDate(c.now, c.timeZone);
  const r = schema.medicationReports;
  const reports = meds.length
    ? await db.select({ medicationId: r.medicationId, slot: r.slot, status: r.status, reportedAt: r.reportedAt }).from(r).where(and(eq(r.householdId, c.householdId), eq(r.elderId, c.elderId), eq(r.localDate, today), isNull(r.supersededBy)))
    : [];
  const w = schema.wellnessEvents;
  const since = addDays(today, -2);
  const wellness = await db.select({ kind: w.kind, label: w.label, localDate: w.localDate }).from(w).where(and(eq(w.householdId, c.householdId), eq(w.elderId, c.elderId), gte(w.localDate, since))).orderBy(desc(w.createdAt)).limit(4);
  const medLines = meds.map((m) => `- "${displayName(m)}" (also: ${[m.name.replace(/\s*\([^)]*\)\s*$/, ""), ...m.aliases.slice(1)].join(", ")}); times: ${m.slots.join(", ") || "none"}`);
  const reportLines = reports.map((x) => {
    const med = meds.find((m) => m.id === x.medicationId);
    return `- ${med ? displayName(med) : "a medicine"}, ${x.slot} today: ${x.status === "taken" ? "they told you they took it" : "they told you they did not take it"} (${spokenClock(x.reportedAt, c.timeZone).text})`;
  });
  const wellnessLines = wellness.map((x) => `- ${x.localDate === today ? "today" : x.localDate === addDays(today, -1) ? "yesterday" : "2 days ago"}: ${x.kind}: ${x.label}`);
  return { medLines, reportLines, wellnessLines };
}
