import { and, eq, lt } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { createSession } from "@/server/auth/sessions";
import { appendCareEvent } from "@/server/events";

export const DEMO_TTL_HOURS = 24;
/** The elder's stored name in a fresh household, until they say their own during spoken setup. Screens show no name for it. */
export const UNSET_ELDER_NAME = "Elder (not set up yet)";
/** Setup was finished without giving a name. */
export const UNNAMED_ELDER = "Your elder";

/** The name to show for an elder: their own once given, otherwise a label that is true about whether setup is finished. */
export function elderLabel(u: { displayName: string; preferredName?: string | null; onboardedAt?: Date | null }): string {
  if (u.displayName !== UNSET_ELDER_NAME) return u.displayName;
  return u.preferredName ?? (u.onboardedAt ? UNNAMED_ELDER : UNSET_ELDER_NAME);
}
/** "fresh": empty household, nobody named, spoken setup from zero. "sample": the populated, clearly labelled synthetic family. */
export type DemoKind = "fresh" | "sample";

// Entirely synthetic. Names and medicines are labelled so no screen can be mistaken for real records.
const SYNTHETIC = {
  household: "Synthetic demo household",
  elder: "Lakshmi (synthetic)",
  caregiver: "Ravi (synthetic)",
  medications: [
    {
      name: "Amlodipine (synthetic)",
      aliases: ["BP tablet", "BP goli", "blood pressure tablet", "బీపీ టాబ్లెట్", "బీపీ గోలీ", "बीपी टैबलेट", "बीपी की गोली"],
      doseText: "Synthetic demo entry — not medical advice",
      slots: [{ slot: "morning", dueTime: "08:00" }],
    },
    {
      name: "Metformin (synthetic)",
      aliases: ["sugar tablet", "sugar goli", "diabetes tablet", "షుగర్ టాబ్లెట్", "షుగర్ గోలీ", "शुगर टैबलेट", "शुगर की गोली"],
      doseText: "Synthetic demo entry — not medical advice",
      slots: [
        { slot: "morning", dueTime: "08:30" },
        { slot: "night", dueTime: "20:30" },
      ],
    },
  ],
} as const;

/** Creates an isolated synthetic household and a caregiver session for the requesting device. */
/** `withMedicines`: a fresh household whose family has already entered the sample medicines (the live experience); the elder still sets herself up by voice. */
export async function createSyntheticDemoHousehold(input: { deviceLabel: string; kind?: DemoKind; withMedicines?: boolean }) {
  const fresh = input.kind === "fresh";
  const sample = input.kind === "sample";
  const db = getDb();
  // Retention: expired demo households (and everything under them, via cascade) are removed here.
  await db
    .delete(schema.households)
    .where(and(eq(schema.households.isSyntheticDemo, true), lt(schema.households.expiresAt, new Date())));

  return db.transaction(async (tx) => {
    const [household] = await tx
      .insert(schema.households)
      .values({
        name: fresh ? "Synthetic demo household (fresh start)" : SYNTHETIC.household,
        isSyntheticDemo: true,
        expiresAt: new Date(Date.now() + DEMO_TTL_HOURS * 3_600_000),
      })
      .returning({ id: schema.households.id });
    const [elder, caregiver] = await tx
      .insert(schema.users)
      .values([
        { householdId: household.id, role: "elder", displayName: fresh ? UNSET_ELDER_NAME : SYNTHETIC.elder, preferredLanguage: "te-IN", ...(sample ? { onboardedAt: new Date(), preferredName: "Lakshmi" } : {}) },
        { householdId: household.id, role: "caregiver", displayName: fresh ? "Caregiver (synthetic)" : SYNTHETIC.caregiver, preferredLanguage: "en-IN" },
      ])
      .returning({ id: schema.users.id, role: schema.users.role });
    if (elder.role !== "elder" || caregiver.role !== "caregiver") throw new Error("unexpected insert order");

    if (sample) {
      // The sample family: a few memories the elder "chose" to keep, so personalised replies can be seen straight away.
      await tx.insert(schema.consents).values({ householdId: household.id, elderId: elder.id, kind: "remember_preferences", textVersion: "2026-11-29.memory.v1" });
      await tx.insert(schema.elderMemories).values([
        { householdId: household.id, elderId: elder.id, kind: "family", label: "daughter", value: "Priya" },
        { householdId: household.id, elderId: elder.id, kind: "interest", label: "old film songs", value: "interest" },
        { householdId: household.id, elderId: elder.id, kind: "routine", label: "morning walk", value: "daily routine" },
      ]);
    }
    for (const med of fresh && !input.withMedicines ? [] : SYNTHETIC.medications) {
      const [row] = await tx
        .insert(schema.medications)
        .values({ householdId: household.id, elderId: elder.id, name: med.name, aliases: [...med.aliases], doseText: med.doseText })
        .returning({ id: schema.medications.id });
      await tx.insert(schema.medicationSlots).values(med.slots.map((s) => ({ medicationId: row.id, ...s })));
    }

    const session = await createSession(tx, {
      userId: caregiver.id,
      householdId: household.id,
      role: "caregiver",
      deviceLabel: input.deviceLabel,
    });
    await appendCareEvent(tx, { householdId: household.id, actorUserId: caregiver.id, type: "demo.created" });
    return { token: session.token, householdId: household.id, caregiverId: caregiver.id, elderId: elder.id };
  });
}
