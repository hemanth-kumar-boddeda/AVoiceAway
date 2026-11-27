import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { saathiSql?: postgres.Sql; saathiDb?: Db };

/** Lazily connects so builds and keyless startup never need a database. */
export function getDb(): Db {
  if (globalForDb.saathiDb) return globalForDb.saathiDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: 5, onnotice: () => {} });
  globalForDb.saathiSql = client;
  globalForDb.saathiDb = drizzle(client, { schema });
  return globalForDb.saathiDb;
}

export async function closeDb(): Promise<void> {
  await globalForDb.saathiSql?.end({ timeout: 5 });
  globalForDb.saathiSql = undefined;
  globalForDb.saathiDb = undefined;
}

export { schema };
