import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { avoiceawaySql?: postgres.Sql; avoiceawayDb?: Db };

/** Lazily connects so builds and keyless startup never need a database. */
export function getDb(): Db {
  if (globalForDb.avoiceawayDb) return globalForDb.avoiceawayDb;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: 5, onnotice: () => {} });
  globalForDb.avoiceawaySql = client;
  globalForDb.avoiceawayDb = drizzle(client, { schema });
  return globalForDb.avoiceawayDb;
}

export async function closeDb(): Promise<void> {
  await globalForDb.avoiceawaySql?.end({ timeout: 5 });
  globalForDb.avoiceawaySql = undefined;
  globalForDb.avoiceawayDb = undefined;
}

export { schema };
