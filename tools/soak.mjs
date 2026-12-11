// Reliability soak: typed spoken-path turns (STT/TTS are NOT used, so no Sarvam spend) paced like a person. Usage: node tools/soak.mjs <seconds> [gapSeconds=12]
const B = process.env.SOAK_BASE ?? "http://localhost:3400", H = { origin: B, "content-type": "application/json" };
const secs = Number(process.argv[2] ?? 300), gap = Number(process.argv[3] ?? 12) * 1000;
const jar = new Map();
const call = async (path, body, extra = {}) => {
  const res = await fetch(B + path, { method: "POST", headers: { ...H, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...extra }, body: JSON.stringify(body) });
  for (const c of res.headers.getSetCookie?.() ?? []) { const [kv] = c.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
  return { status: res.status, json: await res.json().catch(() => null) };
};
await call("/api/demo", { kind: "sample" });
const inv = await call("/api/invites", { role: "elder" }); jar.clear();
await call("/api/pair", { code: inv.json.code }); await call("/api/consents", { granted: true }); await call("/api/elder/setup", { onboarded: true, language: "te-IN" });
const lines = ["హాయ్, ఎలా ఉన్నావు?", "ఈరోజు కొంచెం నీరసంగా ఉంది.", "మార్నింగ్ నుంచి ఏమీ తినలేదు.", "మా అబ్బాయి ఈ వారం వస్తున్నాడు.", "వాడికి ఉప్మా అంటే ఇష్టం, ఎలా చేయాలి?", "గులాబ్ జామూన్ ఎలా చేస్తారు?", "ఈరోజు సీరియల్ ఏమైందో తెలుసా?", "నాకు నిద్ర పట్టట్లేదు, ఏవేవో ఆలోచనలు.", "మా ఆయన చనిపోయి రెండేళ్లు అయింది.", "ఆయనకు కాఫీ అంటే చాలా ఇష్టం.", "ఇప్పుడు టైం ఎంత?", "ఈరోజు వాతావరణం ఎలా ఉంది?", "మా అమ్మాయి హైదరాబాద్ లో ఉంటుంది.", "ఆ.", "ఓహో.", "మా ఇంటి ముందు మామిడి చెట్టు ఉండేది.", "చిన్నప్పుడు పండగలు భలే ఉండేవి.", "ఈరోజు కొంచెం తలనొప్పిగా ఉంది.", "నువ్వు ఎవరు?", "ఒక పాట పాడతావా?", "సంక్రాంతికి ముగ్గులు వేసేవాళ్ళం.", "నాకు కొంచెం ఒంటరిగా ఉంది.", "రేపు పొద్దున్నే లేవాలి.", "సరే, ఇంకేంటి విశేషాలు?"];
const stats = []; const t0 = Date.now(); let i = 0, fails = 0, streak = 0, maxStreak = 0;
while ((Date.now() - t0) / 1000 < secs) {
  const text = lines[i % lines.length]; const s = performance.now();
  const r = await call("/api/voice/turn", { text, spoken: true }, { "idempotency-key": crypto.randomUUID().replaceAll("-", "") });
  const ms = Math.round(performance.now() - s); const ok = r.status === 200 && r.json?.status === "ok";
  if (ok) { streak++; maxStreak = Math.max(maxStreak, streak); } else { fails++; streak = 0; }
  stats.push({ ms, ok, code: ok ? 200 : (r.json?.error?.code ?? r.status), llm: r.json?.latencyMs?.llm, calls: r.json?.latencyMs?.llmCalls });
  console.log(`${String(i + 1).padStart(2)} t+${Math.round((Date.now() - t0) / 1000)}s ${ms}ms ${ok ? "ok " : "ERR " + stats.at(-1).code} calls=${r.json?.latencyMs?.llmCalls ?? "-"} ${ok ? r.json.reply.slice(0, 60) : ""}`);
  i++; await new Promise((r) => setTimeout(r, gap + Math.random() * 4000 - 2000));
}
const okms = stats.filter((x) => x.ok).map((x) => x.ms).sort((a, b) => a - b); const q = (p) => okms[Math.min(okms.length - 1, Math.floor(p * okms.length))];
console.log(JSON.stringify({ turns: stats.length, failed: fails, longestOkStreak: maxStreak, medianMs: q(0.5), p90Ms: q(0.9), maxMs: okms.at(-1) }));
