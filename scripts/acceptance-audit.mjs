// Read-only audit of what a human acceptance run left in the database: care-action correctness at a glance. Never prints words spoken.
// Usage: node scripts/acceptance-audit.mjs [minutesBack=90]      (uses DATABASE_URL, or the one in .env)
import { readFileSync } from "node:fs";
import postgres from "postgres";
const url = process.env.DATABASE_URL ?? /^DATABASE_URL=(.+)$/m.exec(readFileSync(".env", "utf8"))?.[1]?.trim();
if (!url) (console.error("No DATABASE_URL"), process.exit(1));
const sql = postgres(url, { max: 1, onnotice: () => {} });
const since = new Date(Date.now() - (Number(process.argv[2]) || 90) * 60_000);
const h = (await sql`select id, created_at from households order by created_at desc limit 1`)[0];
if (!h) (console.log("No household."), process.exit(0));
console.log(`household ${h.id} (newest), created ${h.created_at.toISOString()}\n`);
const n = async (label, q) => console.log(label.padEnd(44), (await q)[0].c);
const hid = h.id;
await n("elder turns", sql`select count(*)::int c from conversation_turns where household_id=${hid} and role='elder' and created_at>=${since}`);
await n("assistant turns", sql`select count(*)::int c from conversation_turns where household_id=${hid} and role='assistant' and created_at>=${since}`);
await n("DUPLICATE idempotency keys (must be 0)", sql`select count(*)::int c from (select idempotency_key from conversation_turns where household_id=${hid} and role='elder' and idempotency_key is not null group by 1 having count(*)>1) d`);
await n("turns with no reply (failed or cancelled)", sql`select count(*)::int c from conversation_turns e where household_id=${hid} and role='elder' and not exists (select 1 from conversation_turns a where a.idempotency_key=e.idempotency_key and a.role='assistant')`);
await n("medicine reports (said, unverified)", sql`select count(*)::int c from medication_reports where household_id=${hid}`);
await n("medicine reports duplicated per turn (must be 0)", sql`select count(*)::int c from (select turn_id from medication_reports where household_id=${hid} and turn_id is not null group by turn_id, medication_id, slot having count(*)>1) d`);
await n("wellness notes", sql`select count(*)::int c from wellness_events where household_id=${hid}`);
await n("pending proposals still open", sql`select count(*)::int c from pending_care_actions where household_id=${hid} and state='pending'`);
await n("memories kept", sql`select count(*)::int c from elder_memories where household_id=${hid}`);
console.log("\nconsents (kind, granted, revoked):");
for (const r of await sql`select kind, granted_at, revoked_at from consents where household_id=${hid} order by granted_at`) console.log(" ", r.kind.padEnd(34), r.granted_at?.toISOString() ?? "-", r.revoked_at?.toISOString() ?? "active");
console.log("\nalerts (source, state, acknowledged):");
for (const r of await sql`select source, state, urgent_kind, uncertain, acknowledged_at, created_at from alerts where household_id=${hid} order by created_at`) console.log(" ", r.source.padEnd(9), r.state.padEnd(10), String(r.urgent_kind ?? "-").padEnd(10), r.uncertain ? "uncertain" : "clear", r.acknowledged_at ? "ack " + r.acknowledged_at.toISOString() : "not acknowledged");
await sql.end();
