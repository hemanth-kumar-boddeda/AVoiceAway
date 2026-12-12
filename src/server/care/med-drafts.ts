import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireRole, type SessionUser } from "@/server/auth/sessions";
import { hasActiveConsent } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";

/**
 * Medicines the elder NAMED during spoken setup. They are drafts: a caregiver reads the name, enters the dose from the actual
 * prescription, ticks that they checked it, and only then does it join the medicine list and start getting reminders.
 * Nothing here is inferred, and a draft the elder has not shared (no active consent) is not shown.
 */
export const DEFAULT_DUE: Record<string, string> = { morning: "08:00", afternoon: "13:00", evening: "18:00", night: "21:00" };
const SLOTS = ["morning", "afternoon", "evening", "night"] as const;

export type MedicineDraft = { id: string; heardName: string; heardSlots: string[]; createdAt: string };

export async function listDrafts(actor: SessionUser): Promise<MedicineDraft[]> {
  requireRole(actor, "caregiver");
  if (!(await hasActiveConsent(actor.householdId))) return [];
  const d = schema.medicationDrafts;
  const rows = await getDb().select().from(d).where(and(eq(d.householdId, actor.householdId), eq(d.status, "draft"))).orderBy(d.createdAt);
  return rows.map((r) => ({ id: r.id, heardName: r.heardName, heardSlots: r.heardSlots, createdAt: r.createdAt.toISOString() }));
}

export const ConfirmBody = z.object({
  name: z.string().trim().min(1).max(60),
  doseText: z.string().trim().min(1, "Enter the dose exactly as written on the prescription.").max(80),
  slots: z.array(z.enum(SLOTS)).min(1, "Choose at least one time of day.").max(4),
  checkedAgainstPrescription: z.literal(true, { message: "Confirm you checked this against the prescription." }),
});

async function loadOwnDraft(tx: Pick<ReturnType<typeof getDb>, "select">, actor: SessionUser, id: string) {
  const d = schema.medicationDrafts;
  const [row] = await tx.select().from(d).where(and(eq(d.id, id), eq(d.householdId, actor.householdId), eq(d.status, "draft"))).limit(1);
  if (!row) throw new AppError(404, "not_found", "That medicine note was not found, or it was already handled.");
  return row;
}

export async function confirmDraft(actor: SessionUser, id: string, input: z.infer<typeof ConfirmBody>) {
  requireRole(actor, "caregiver");
  return getDb().transaction(async (tx) => {
    const draft = await loadOwnDraft(tx, actor, id);
    // One schedule per medicine: a name already on the active list is never added a second time.
    const m = schema.medications;
    const same = await tx.select({ name: m.name }).from(m).where(and(eq(m.householdId, actor.householdId), eq(m.elderId, draft.elderId), eq(m.active, true)));
    if (same.some((x) => x.name.toLowerCase() === input.name.toLowerCase())) throw new AppError(409, "duplicate_medicine", `${input.name} is already on the medicine list.`);
    const [med] = await tx
      .insert(schema.medications)
      .values({ householdId: actor.householdId, elderId: draft.elderId, name: input.name, aliases: [...new Set([draft.heardName.toLowerCase(), ...aliasesFor(input.name)])], doseText: input.doseText })
      .returning({ id: schema.medications.id });
    await tx.insert(schema.medicationSlots).values(input.slots.map((slot) => ({ medicationId: med.id, slot, dueTime: DEFAULT_DUE[slot] })));
    await tx.update(schema.medicationDrafts).set({ status: "confirmed", resolvedBy: actor.userId, resolvedAt: new Date() }).where(eq(schema.medicationDrafts.id, id));
    await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "medication.draft_confirmed", payload: { medicationId: med.id } });
    return { medicationId: med.id };
  });
}

export async function dismissDraft(actor: SessionUser, id: string) {
  requireRole(actor, "caregiver");
  await getDb().transaction(async (tx) => {
    await loadOwnDraft(tx, actor, id);
    await tx.update(schema.medicationDrafts).set({ status: "dismissed", resolvedBy: actor.userId, resolvedAt: new Date() }).where(eq(schema.medicationDrafts.id, id));
    await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "medication.draft_dismissed" });
  });
}

/** A caregiver adds a medicine the elder could not state: same safeguards as confirming a draft (consent, prescription check, no duplicate), audited. */
export const AddBody = ConfirmBody;

// How the common demo medicines are SAID in Telugu and Hindi, so "షుగర్ టాబ్లెట్" finds "Sugar tablet" however the speech comes back.
const SPOKEN: [RegExp, string[]][] = [
  [/\bbp\b|blood pressure|pressure/i, ["బీపీ", "బిపి", "బి పి", "రక్తపోటు", "बीपी", "बी पी", "ब्लड प्रेशर"]],
  [/sugar|diabet/i, ["షుగర్", "శుగర్", "చక్కెర", "డయాబెటిస్", "शुगर", "मधुमेह"]],
];
export const aliasesFor = (name: string): string[] => [name.toLowerCase(), ...SPOKEN.filter(([re]) => re.test(name)).flatMap(([, words]) => words)];
export async function addMedicineDirect(actor: SessionUser, input: z.infer<typeof ConfirmBody>) {
  requireRole(actor, "caregiver");
  if (!(await hasActiveConsent(actor.householdId))) throw new AppError(403, "consent_required", "Waiting for the elder's consent to share care records.");
  return getDb().transaction(async (tx) => {
    const u = schema.users;
    const [elder] = await tx.select({ id: u.id }).from(u).where(and(eq(u.householdId, actor.householdId), eq(u.role, "elder"))).limit(1);
    if (!elder) throw new AppError(404, "not_found", "No elder in this household.");
    const m = schema.medications;
    const same = await tx.select({ name: m.name }).from(m).where(and(eq(m.householdId, actor.householdId), eq(m.elderId, elder.id), eq(m.active, true)));
    if (same.some((x) => x.name.toLowerCase() === input.name.toLowerCase())) throw new AppError(409, "duplicate_medicine", `${input.name} is already on the medicine list.`);
    const [med] = await tx.insert(m).values({ householdId: actor.householdId, elderId: elder.id, name: input.name, aliases: aliasesFor(input.name), doseText: input.doseText }).returning({ id: m.id });
    await tx.insert(schema.medicationSlots).values(input.slots.map((slot) => ({ medicationId: med.id, slot, dueTime: DEFAULT_DUE[slot] })));
    await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "medication.added_by_caregiver", payload: { medicationId: med.id } });
    return { medicationId: med.id };
  });
}
