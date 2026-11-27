import { and, eq, lt } from "drizzle-orm";
import { getDb, schema } from "@/server/db";
import { createSession } from "@/server/auth/sessions";
import { appendCareEvent } from "@/server/events";

export const DEMO_TTL_HOURS = 24;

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
export async function createSyntheticDemoHousehold(input: { deviceLabel: string }) {
  const db = getDb();
  // Retention: expired demo households (and everything under them, via cascade) are removed here.
  await db
    .delete(schema.households)
    .where(and(eq(schema.households.isSyntheticDemo, true), lt(schema.households.expiresAt, new Date())));

  return db.transaction(async (tx) => {
    const [household] = await tx
      .insert(schema.households)
      .values({
        name: SYNTHETIC.household,
        isSyntheticDemo: true,
        expiresAt: new Date(Date.now() + DEMO_TTL_HOURS * 3_600_000),
      })
      .returning({ id: schema.households.id });
    const [elder, caregiver] = await tx
      .insert(schema.users)
      .values([
        { householdId: household.id, role: "elder", displayName: SYNTHETIC.elder, preferredLanguage: "te-IN" },
        { householdId: household.id, role: "caregiver", displayName: SYNTHETIC.caregiver, preferredLanguage: "en-IN" },
      ])
      .returning({ id: schema.users.id, role: schema.users.role });
    if (elder.role !== "elder" || caregiver.role !== "caregiver") throw new Error("unexpected insert order");

    for (const med of SYNTHETIC.medications) {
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
