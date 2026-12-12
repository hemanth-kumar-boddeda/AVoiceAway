// Typed chest-pain utterance through the real turn route on a SAFE (telephony-blank) server; reports what the family and the dispatcher see.
import { chromium, request } from "@playwright/test";
const base = process.argv[2] ?? "http://localhost:3500", phrase = process.argv[3] ?? "I have chest pain", lang = process.argv[4];
const o = { origin: base, "content-type": "application/json" };
const h = `tools/.household/${process.env.H ?? "A"}`;
const cg = await request.newContext({ baseURL: base, storageState: `${h}-cg.json` }), el = await request.newContext({ baseURL: base, storageState: `${h}-el.json` });
if (lang) await el.post("/api/elder/setup", { headers: o, data: { language: lang } });
console.log("phone save:", (await cg.post("/api/care/contact", { headers: o, data: { phone: "+919999900001" } })).status());
const t = await el.post("/api/voice/turn", { headers: { ...o, "idempotency-key": "chest" + Date.now() }, data: { text: phrase } });
const tj = await t.json().catch(() => ({})); console.log("turn:", t.status(), tj.status, JSON.stringify(tj.reply ?? tj.error ?? "").slice(0, 160), "urgent:", tj.urgent ?? tj.alert ?? "");
await new Promise((r) => setTimeout(r, 12000));
const a = await (await cg.get("/api/alerts")).json();
console.log("telephony:", JSON.stringify(a.telephony), "scheduler:", JSON.stringify(a.scheduler));
for (const x of a.alerts.slice(0, 2)) { console.log("alert", x.source, x.urgentKind, x.state, "unreached:", x.unreached); for (const d of x.deliveries) console.log("  ", d.channel, "L" + d.level, d.state, d.error ?? "", d.evidence ?? ""); }
