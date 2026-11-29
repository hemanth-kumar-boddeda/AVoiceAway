import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { E164 } from "@/server/alerts/telephony";
import { requireRole, type SessionUser } from "@/server/auth/sessions";
import { requireCareRecordAccess } from "@/server/consent";
import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";

/** Family and emergency numbers a caregiver types in. Needs the elder's active sharing consent; household-scoped; every change is audited. */
export const ContactBody = z.object({
  name: z.string().trim().min(1).max(60),
  relation: z.string().trim().max(40).nullish(),
  phone: z.string().trim().regex(E164, "Use international format, for example +919876543210"),
  isEmergency: z.boolean().default(false),
});

export type FamilyContact = { id: string; name: string; relation: string | null; phone: string; isEmergency: boolean };

async function elderOf(householdId: string) {
  const [e] = await getDb().select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.householdId, householdId), eq(schema.users.role, "elder"))).limit(1);
  if (!e) throw new AppError(404, "not_found", "No elder in this household.");
  return e.id;
}

export async function listContacts(actor: SessionUser): Promise<FamilyContact[]> {
  requireRole(actor, "caregiver");
  await requireCareRecordAccess(actor);
  const c = schema.familyContacts;
  const rows = await getDb().select().from(c).where(eq(c.householdId, actor.householdId)).orderBy(c.createdAt);
  return rows.map((r) => ({ id: r.id, name: r.name, relation: r.relation, phone: r.phone, isEmergency: r.isEmergency }));
}

export async function addContact(actor: SessionUser, input: z.infer<typeof ContactBody>) {
  requireRole(actor, "caregiver");
  await requireCareRecordAccess(actor);
  const elderId = await elderOf(actor.householdId);
  return getDb().transaction(async (tx) => {
    const [dup] = await tx.select({ id: schema.familyContacts.id }).from(schema.familyContacts).where(and(eq(schema.familyContacts.elderId, elderId), eq(schema.familyContacts.phone, input.phone))).limit(1);
    if (dup) throw new AppError(409, "duplicate_contact", "That number is already saved.");
    const [row] = await tx.insert(schema.familyContacts).values({ householdId: actor.householdId, elderId, name: input.name, relation: input.relation || null, phone: input.phone, isEmergency: input.isEmergency, addedBy: actor.userId }).returning({ id: schema.familyContacts.id });
    // The number itself stays out of the audit trail; only that a contact was added and its kind.
    await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "contact.added", payload: { contactId: row.id, isEmergency: input.isEmergency } });
    return { id: row.id };
  });
}

export async function removeContact(actor: SessionUser, id: string) {
  requireRole(actor, "caregiver");
  await requireCareRecordAccess(actor);
  await getDb().transaction(async (tx) => {
    const gone = await tx.delete(schema.familyContacts).where(and(eq(schema.familyContacts.id, id), eq(schema.familyContacts.householdId, actor.householdId))).returning({ id: schema.familyContacts.id });
    if (gone.length === 0) throw new AppError(404, "not_found", "That contact was not found.");
    await appendCareEvent(tx, { householdId: actor.householdId, actorUserId: actor.userId, type: "contact.removed", payload: { contactId: id } });
  });
}
