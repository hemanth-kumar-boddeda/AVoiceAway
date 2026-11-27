import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";

/**
 * Fixed-window counter in Postgres (one atomic upsert), so limits hold across
 * restarts and multiple serverless instances.
 */
export async function consumeRateLimit(key: string, limit: number, windowSeconds: number) {
  const window = sql`make_interval(secs => ${windowSeconds})`;
  const rows = await getDb().execute<{ count: number; retry_after: number }>(sql`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start <= now() - ${window} then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start <= now() - ${window} then now() else rate_limits.window_start end
    returning count, ceil(extract(epoch from (window_start + ${window} - now())))::int as retry_after
  `);
  const { count, retry_after } = rows[0];
  return { allowed: count <= limit, retryAfterSeconds: Math.max(1, retry_after) };
}
