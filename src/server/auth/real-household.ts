import { getDb, schema } from "@/server/db";
import { AppError } from "@/server/errors";
import { appendCareEvent } from "@/server/events";
import { createSession } from "./sessions";

/** Real (non-synthetic) households are off unless the operator turns them on. The judge deployment keeps this off. */
export const realHouseholdsEnabled = (env: Record<string, string | undefined> = process.env) => env.REAL_HOUSEHOLDS_ENABLED === "1";

/**
 * Elder-first start for a real household: the elder's own phone creates the household and holds its only authority.
 * Caregivers join later with a code the elder creates, and see nothing until the elder consents. No caregiver can create
 * an elder session, so no caregiver can grant consent in the elder's name.
 */
export async function createRealHousehold(input: { displayName: string; deviceLabel: string }, env: Record<string, string | undefined> = process.env) {
  if (!realHouseholdsEnabled(env)) throw new AppError(403, "real_households_disabled", "Real households are not enabled on this server. Use the synthetic demo.");
  const displayName = input.displayName.trim().slice(0, 60);
  if (!displayName) throw new AppError(400, "display_name_required", "Please enter your name.");
  return getDb().transaction(async (tx) => {
    const [household] = await tx.insert(schema.households).values({ name: `${displayName}'s family`, isSyntheticDemo: false }).returning({ id: schema.households.id });
    const [elder] = await tx.insert(schema.users).values({ householdId: household.id, role: "elder", displayName }).returning({ id: schema.users.id });
    const session = await createSession(tx, { userId: elder.id, householdId: household.id, role: "elder", deviceLabel: input.deviceLabel });
    await appendCareEvent(tx, { householdId: household.id, actorUserId: elder.id, type: "household.created", payload: { by: "elder" } });
    return { token: session.token, householdId: household.id, elderId: elder.id };
  });
}
