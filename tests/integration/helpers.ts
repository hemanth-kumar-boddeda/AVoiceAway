import { sql } from "drizzle-orm";
import { afterAll, beforeEach } from "vitest";
import { closeDb, getDb } from "@/server/db";

export function withCleanDatabase() {
  beforeEach(async () => {
    await getDb().execute(sql`truncate households, rate_limits restart identity cascade`);
  });
  afterAll(async () => {
    await closeDb();
  });
}
