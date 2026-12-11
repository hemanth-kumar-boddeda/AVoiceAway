import type postgres from "postgres";

/**
 * Empties the E2E database between tests. Pages a test opened in extra browser contexts can still be polling the server (care feed,
 * alerts) while the next test starts, and TRUNCATE ... CASCADE then competes with their reads for locks. Postgres resolves that by
 * aborting one side: a "deadlock detected" (40P01) or, with a lock timeout, 55P03. Both are retryable by definition, so the reset
 * retries a few times instead of failing an unrelated test (seen once in a full run, in phase7-offline).
 */
export async function resetDatabase(sql: postgres.Sql, attempts = 5): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await sql`truncate households, rate_limits restart identity cascade`;
      return;
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (i >= attempts || (code !== "40P01" && code !== "55P03")) throw err;
      await new Promise((r) => setTimeout(r, 100 * i));
    }
  }
}
