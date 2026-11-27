// Applies SQL migrations from ./drizzle. Plain JS so it runs in the production container
// with only drizzle-orm + postgres present (no drizzle-kit, no TypeScript).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate] DATABASE_URL is not set");
  process.exit(1);
}

const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), "..", "drizzle");
const sql = postgres(url, { max: 1, onnotice: () => {} });

const started = Date.now();
for (let attempt = 1; ; attempt++) {
  try {
    await sql`select 1`;
    break;
  } catch (err) {
    if (attempt >= 30) {
      console.error("[migrate] database unreachable:", err.message);
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

try {
  await migrate(drizzle(sql), { migrationsFolder });
  console.log(`[migrate] migrations up to date (${Date.now() - started} ms)`);
} catch (err) {
  console.error("[migrate] failed:", err);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
