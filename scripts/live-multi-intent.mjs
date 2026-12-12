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

// Multi-intent verification on a RUNNING app (Gemini free tier, typed turns, no TTS, no phone). Synthetic household per case.
//   AVOICEAWAY_URL=http://127.0.0.1:3100 node scripts/live-multi-intent.mjs
async function household() {
  const cg = new Jar(), elder = new Jar();
  for (;;) {
    const d = await cg.req("/api/demo", { method: "POST" });
    if (d.status === 201) break;
    if (d.status !== 429) throw new Error(`demo failed: ${d.status}`);
    const wait = Number(d.headers.get("retry-after") ?? 60) + 2;
    console.log(`  demo rate limit, waiting ${wait}s`);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
  const { code } = await (await cg.req("/api/invites", { method: "POST", headers: json, body: JSON.stringify({ role: "elder" }) })).json();
  await elder.req("/api/pair", { method: "POST", headers: json, body: JSON.stringify({ code }) });
  return elder;
}
let n = 0;
async function say(elder, text) {
  const key = `multi-${++n}-${Date.now()}`;
  let res, body;
  for (let a = 0; a < 4; a++) {
    res = await elder.req("/api/voice/turn", { method: "POST", headers: { ...json, "idempotency-key": key }, body: JSON.stringify({ text }) });
    body = await res.json();
    const msg = String(body.reply ?? body.error?.message ?? "");
    if (res.status !== 502 && !/rate limit/i.test(msg)) break;
    await new Promise((r) => setTimeout(r, 25000));
  }
  await new Promise((r) => setTimeout(r, 4500)); // stay under 15 requests a minute
  return { you: text, status: res.status, reply: body.reply ?? body.error?.message, kind: body.care?.kind ?? null };
}
const CASES = [
  { id: "en medicine+symptom", say: "I took my BP tablet this morning but I feel dizzy", yes: "yes", expectMed: ["BP:morning:taken"], expectWell: ["symptom"] },
  { id: "te medicine+symptom", say: "ఈ రోజు ఉదయం BP టాబ్లెట్ వేసుకున్నాను, కానీ తల తిరుగుతోంది", yes: "అవును", expectMed: ["BP:morning:taken"], expectWell: ["symptom"] },
  { id: "hi medicine+symptom", say: "मैंने सुबह की BP की गोली ली लेकिन सिर में दर्द है", yes: "हाँ", expectMed: ["BP:morning:taken"], expectWell: ["symptom"] },
  { id: "en two medicines", say: "I took my BP tablet and my sugar tablet this morning", yes: "yes", expectMed: ["BP:morning:taken", "sugar:morning:taken"], expectWell: [] },
  { id: "en taken + not taken", say: "I took my BP tablet this morning but I did not take my sugar tablet", yes: "yes", expectMed: ["BP:morning:taken"], expectNot: ["sugar:morning:taken"], expectWell: [] },
  { id: "en meal+sleep+symptom", say: "I slept badly, had two idlis, and my knee hurts", yes: "yes", expectMed: [], expectWell: ["sleep", "meal", "symptom"] },
];
const results = [];
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY) : null, REPEAT = Number(process.env.REPEAT ?? 1);
for (const c of CASES.filter((c) => !ONLY || ONLY.test(c.id)).flatMap((c) => Array(REPEAT).fill(c))) {
  const elder = await household();
  const turns = [await say(elder, c.say)];
  for (let i = 0; i < 3 && /confirmation_needed|clarify/.test(turns.at(-1).kind ?? ""); i++) turns.push(await say(elder, c.yes));
  const day = (await (await elder.req("/api/care/digest?days=1")).json()).days?.[0] ?? {};
  const meds = (day.medications ?? []).map((m) => `${String(m.medication).split(" ")[0]}:${m.slot}:${m.status}`);
  const well = (day.wellness ?? []).map((w) => w.kind);
  const missingMed = c.expectMed.filter((e) => !meds.includes(e));
  const missingWell = c.expectWell.filter((k) => !well.includes(k));
  const wrong = (c.expectNot ?? []).filter((e) => meds.includes(e));
  const ok = !missingMed.length && !missingWell.length && !wrong.length;
  console.log(`${ok ? "PASS" : "FAIL"} [${c.id}] kinds=${turns.map((t) => t.kind ?? "-").join(">")} meds=${JSON.stringify(meds)} wellness=${JSON.stringify(well)}${ok ? "" : ` missingMed=${JSON.stringify(missingMed)} missingWell=${JSON.stringify(missingWell)} wrong=${JSON.stringify(wrong)}`}`);
  turns.forEach((t) => console.log(`     ${t.you.slice(0, 60)} -> ${String(t.reply).slice(0, 110)}`));
  results.push({ ...c, ok, turns, meds, well });
}
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} passed`);
writeFileSync("docs/phase-reports/live-multi-intent.json", JSON.stringify({ ranAt: new Date().toISOString(), build: "r11 (hzxh-Pj1kkMGwl5eIdcMe)", llm: "gemini (live)", results }, null, 1));
