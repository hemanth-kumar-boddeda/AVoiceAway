import { schema, type Db } from "@/server/db";
import type { Tx } from "@/server/auth/sessions";

/** Every domain write appends here in the same transaction; clients poll it for sync. */
export async function appendCareEvent(
  tx: Db | Tx,
  event: { householdId: string; type: string; actorUserId?: string; payload?: Record<string, unknown> },
) {
  await tx.insert(schema.careEvents).values({
    householdId: event.householdId,
    type: event.type,
    actorUserId: event.actorUserId,
    payload: event.payload ?? {},
  });
}
