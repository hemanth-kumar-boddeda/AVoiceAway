// Live Phase 3 check against the RUNNING app: real Gemini understanding, real database, typed turns, synthetic people.
//   node scripts/live-care.mjs
// No TTS (no voice credits). Prints each turn, then reads the caregiver summary through the real API to prove the
// records persisted and are shared only after consent. Never prints keys. Writes docs/phase-reports/live-care.json.
import { writeFileSync } from "node:fs";

const BASE = process.env.AVOICEAWAY_URL ?? "http://127.0.0.1:3000";
const origin = { origin: BASE };
const json = { "content-type": "application/json" };
class Jar {
  cookies = new Map();
  async req(path, init = {}) {
    const res = await fetch(BASE + path, { ...init, headers: { ...origin, ...init.headers, cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const [k, ...v] = kv.split("="); this.cookies.set(k, v.join("=")); }
    return res;
  }
}
const cg = new Jar(), elder = new Jar();
// The demo endpoint is rate limited per network: wait out a 429 instead of failing.
for (;;) {
  const d = await cg.req("/api/demo", { method: "POST" });
  if (d.status === 201) break;
  if (d.status !== 429) throw new Error(`demo failed: ${d.status}`);
  const wait = Number(d.headers.get("retry-after") ?? 60) + 2;
  console.log(`demo rate limit, waiting ${wait}s`);
  await new Promise((r) => setTimeout(r, wait * 1000));
}
const { code } = await (await cg.req("/api/invites", { method: "POST", headers: json, body: JSON.stringify({ role: "elder" }) })).json();
await elder.req("/api/pair", { method: "POST", headers: json, body: JSON.stringify({ code }) });

const log = [];
let n = 0;
async function say(text) {
  const t0 = performance.now();
  // A free-tier rate limit is retried once after a pause; the same idempotency key makes the retry safe.
  const key = `live-care-${++n}-${Date.now()}`;
  let res, body;
  for (let attempt = 0; attempt < 2; attempt++) {
    res = await elder.req("/api/voice/turn", { method: "POST", headers: { ...json, "idempotency-key": key }, body: JSON.stringify({ text }) });
    body = await res.json();
    if (res.status !== 502) break;
    await new Promise((r) => setTimeout(r, 20000));
  }
  const row = { you: text, status: res.status, avoiceaway: body.reply ?? body.error?.message, care: body.care?.kind ?? null, detail: body.care?.detail, mode: body.mode, ms: Math.round(performance.now() - t0) };
  log.push(row);
  console.log(`${String(n).padStart(2)} ${row.care ?? "-"} | ${text}\n   → ${row.avoiceaway}`);
  return row;
}

await say("Nenu morning BP tablet vesukunna");
await say("avunu");
await say("Did I take my BP tablet today?");
await say("Sugar tablet vesukoledu");
await say("मुझे आज थोड़ा सिर दर्द है");
await say("I had two idlis for breakfast");
await say("Actually I did not take the BP tablet");
await say("yes");
await say("did I take my BP tablet this morning?");
await say("should I take my sugar tablet now?");

console.log("\n-- caregiver before consent --");
const before = await cg.req("/api/care/digest?days=1");
console.log(before.status, (await before.json()).error?.code);
await elder.req("/api/consents", { method: "POST", headers: json, body: JSON.stringify({ granted: true }) });
const after = await (await cg.req("/api/care/digest?days=1")).json();
console.log(JSON.stringify(after.days[0]));
writeFileSync("docs/phase-reports/live-care.json", JSON.stringify({ ranAt: new Date().toISOString(), llm: "gemini (live)", turns: log, caregiverDigestToday: after.days?.[0], digestNote: after.note }, null, 2));
