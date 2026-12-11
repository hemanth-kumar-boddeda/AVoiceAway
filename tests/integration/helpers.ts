import { sql } from "drizzle-orm";
import { settleBackground } from "@/server/background";
import { afterAll, beforeEach } from "vitest";
import { closeDb, getDb } from "@/server/db";

export function withCleanDatabase() {
  // Work a previous test started in the background (an alert being sent) must finish before its rows are wiped or the pool closes.
  beforeEach(async () => {
    await settleBackground();
    await getDb().execute(sql`truncate households, rate_limits restart identity cascade`);
  });
  afterAll(async () => {
    await settleBackground();
    await closeDb();
  });
}

/**
 * These tests inject a fixed clock (`now`) for what the elder says, but consent rows take the database clock. Since sharing windows
 * were added, a record said before the first grant is withheld, so start sharing a day before `base`. Hide rows keep the database
 * clock: they begin after the records were written, as in a real day.
 */
export async function anchorConsents(base: Date) {
  await getDb().execute(sql`update consents set granted_at = ${new Date(base.getTime() - 86_400_000).toISOString()}::timestamptz where kind = 'share_care_records_with_caregivers'`);
}
