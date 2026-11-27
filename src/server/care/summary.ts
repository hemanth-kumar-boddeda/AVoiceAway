import { and, asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { requireCareRecordAccess } from "@/server/consent";
import type { SessionUser } from "@/server/auth/sessions";

/** Medication schedule for the household's elder. Consent-gated for caregivers. */
export async function getCareSummary(actor: SessionUser) {
  await requireCareRecordAccess(actor);
  const db = getDb();
  const { medications: m, medicationSlots: s } = schema;
  const rows = await db
    .select({ id: m.id, name: m.name, aliases: m.aliases, doseText: m.doseText, slot: s.slot, dueTime: s.dueTime })
    .from(m)
    .innerJoin(s, eq(s.medicationId, m.id))
    .where(and(eq(m.householdId, actor.householdId), eq(m.active, true)))
    .orderBy(asc(m.name), asc(s.dueTime));

  const byId = new Map<string, { id: string; name: string; aliases: string[]; doseText: string; slots: { slot: string; dueTime: string }[] }>();
  for (const r of rows) {
    const med = byId.get(r.id) ?? { id: r.id, name: r.name, aliases: r.aliases, doseText: r.doseText, slots: [] };
    med.slots.push({ slot: r.slot, dueTime: r.dueTime.slice(0, 5) });
    byId.set(r.id, med);
  }
  return { householdId: actor.householdId, medications: [...byId.values()] };
}
