import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";

/**
 * Fixed-window counter in Postgres (one atomic upsert), so limits hold across
 * restarts and multiple serverless instances.
 */
/** `amount` lets the same counter measure spend (for example provider credits) instead of requests. */
export async function consumeRateLimit(key: string, limit: number, windowSeconds: number, amount = 1) {
  const window = sql`make_interval(secs => ${windowSeconds})`;
  const rows = await getDb().execute<{ count: number; retry_after: number }>(sql`
    insert into rate_limits (key, window_start, count) values (${key}, now(), ${amount}::int)
    on conflict (key) do update set
      count = case when rate_limits.window_start <= now() - ${window} then ${amount}::int else rate_limits.count + ${amount}::int end,
      window_start = case when rate_limits.window_start <= now() - ${window} then now() else rate_limits.window_start end
    returning count, ceil(extract(epoch from (window_start + ${window} - now())))::int as retry_after
  `);
  const { count, retry_after } = rows[0];
  return { allowed: count <= limit, retryAfterSeconds: Math.max(1, retry_after) };
}

/**
 * All-or-nothing spend: takes `amount` from every budget in `limits`, or from none of them. Unlike consumeRateLimit, a
 * refused request is NOT counted, so an over-budget attempt cannot use up what is left. Rows are locked in key order, so
 * two requests at once cannot both pass on the same remaining balance and cannot deadlock.
 */
export async function spendBudgets(limits: { key: string; limit: number; windowSeconds: number }[], amount: number): Promise<{ allowed: boolean }> {
  const ordered = [...limits].sort((a, b) => (a.key < b.key ? -1 : 1));
  return getDb().transaction(async (tx) => {
    const rows: { key: string; used: number; expired: boolean }[] = [];
    for (const l of ordered) {
      await tx.execute(sql`insert into rate_limits (key, window_start, count) values (${l.key}, now(), 0) on conflict (key) do nothing`);
      const found = await tx.execute<{ count: number; expired: boolean }>(sql`
        select count, (window_start <= now() - make_interval(secs => ${l.windowSeconds})) as expired
        from rate_limits where key = ${l.key} for update`);
      rows.push({ key: l.key, used: found[0].expired ? 0 : found[0].count, expired: found[0].expired });
    }
    const fits = ordered.every((l, i) => rows[i].used + amount <= l.limit);
    if (!fits) return { allowed: false };
    for (let i = 0; i < ordered.length; i++) {
      await tx.execute(sql`
        update rate_limits set count = ${rows[i].used + amount}, window_start = ${rows[i].expired ? sql`now()` : sql`window_start`}
        where key = ${ordered[i].key}`);
    }
    return { allowed: true };
  });
}
