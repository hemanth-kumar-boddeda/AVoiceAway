// Test helper: creates the database named in DATABASE_URL if missing.
// Used only for disposable test databases (avoiceaway_test, avoiceaway_e2e), never for production.
import postgres from "postgres";

const url = new URL(process.env.DATABASE_URL ?? "");
const name = url.pathname.slice(1);
if (!/^avoiceaway_(test|e2e)$/.test(name)) {
  console.error(`[create-db] refusing to create non-test database "${name}"`);
  process.exit(1);
}
url.pathname = "/postgres";
const sql = postgres(url.toString(), { max: 1, onnotice: () => {} });
const [{ exists }] = await sql`select exists(select 1 from pg_database where datname = ${name}) as exists`;
if (!exists) await sql.unsafe(`create database "${name}"`);
console.log(`[create-db] ${name} ${exists ? "exists" : "created"}`);
await sql.end({ timeout: 5 });
