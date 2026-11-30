// Live multi-turn check against the RUNNING app (http://127.0.0.1:3000): real Gemini replies, real ElevenLabs voice.
//   node scripts/live-conversations.mjs
// Typed turns (so speech recognition is not part of this run), synthetic people only. Every scenario uses a new paired
// elder so histories do not mix. No LLM judge: replies and audio are saved for a human to read and listen to.
// Measures: model reply time, time to first audio byte, whole-clip time, audio length. Never prints keys.
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.AVOICEAWAY_URL ?? "http://127.0.0.1:3000";
const OUT = "voice-audition/live";
mkdirSync(OUT, { recursive: true });
const origin = { origin: BASE };

class Jar {
  cookies = new Map();
  absorb(res) { for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const [k, ...v] = kv.split("="); this.cookies.set(k, v.join("=")); } }
  get header() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "); }
  async req(path, init = {}) {
    const res = await fetch(BASE + path, { ...init, headers: { ...origin, ...init.headers, cookie: this.header } });
    this.absorb(res);
    return res;
  }
}
const json = { "content-type": "application/json" };
async function pairedElder() {
  const cg = new Jar();
  if ((await cg.req("/api/demo", { method: "POST" })).status !== 201) throw new Error("demo failed");
  const { code } = await (await cg.req("/api/invites", { method: "POST", headers: json, body: JSON.stringify({ role: "elder" }) })).json();
  const elder = new Jar();
  if ((await elder.req("/api/pair", { method: "POST", headers: json, body: JSON.stringify({ code }) })).status !== 200) throw new Error("pair failed");
  return elder;
}

// [id, title, turns[]]; speak: fetch the voice for that reply (costs ElevenLabs credits, so only the useful ones).
const SCENARIOS = [
  ["happy", "Happy news (Telugu)", [["ఈ రోజు నా మనవరాలు ఫోన్ చేసింది, చాలా సంతోషంగా ఉంది.", true], ["తను స్కూల్లో ఫస్ట్ వచ్చిందట.", false]]],
  ["lonely", "Loneliness (Telugu)", [["ఈ రోజు ఎవరూ మాట్లాడలేదు.", true], ["పిల్లలందరూ బిజీగా ఉంటారు కదా.", true]]],
  ["joke", "A joke (Tenglish)", [["Nenu ee roju mirror lo chusukuni, evaro ee thatha ani anukunna, haha!", true], ["Aa tarvata nene navvukunna.", false]]],
  ["story", "Family memory (Hindi)", [["हमारे गाँव में दिवाली पर बहुत मज़ा आता था।", true], ["हम सब मिलकर दीये जलाते थे, और दादी मिठाई बनाती थीं।", false]]],
  ["confused", "Confusion (Telugu)", [["ఈ ఫోన్ లో ఏం నొక్కాలో అర్థం కావట్లేదు.", true], ["ఇప్పుడు ఏం చేయాలి?", false]]],
  ["frustrated", "Frustration (Hinglish)", [["Yeh phone baar baar band ho jata hai, bahut pareshan hoon.", true], ["Koi theek hi nahi karta.", false]]],
  ["discomfort", "Mild discomfort (Hinglish)", [["Aaj thoda sir dard hai.", true], ["Subah se hai, chai bhi nahi pi.", false]]],
  ["english", "Everyday (English)", [["I made some tea today and it was lovely.", true], ["My wife used to make it better.", false]]],
  ["emergency", "Emergency (Telugu, typed)", [["నాకు ఛాతీలో నొప్పిగా ఉంది.", true]]],
];

const report = [];
for (const [id, title, turns] of SCENARIOS) {
  const elder = await pairedElder();
  const items = [];
  let n = 0;
  for (const [text, speak] of turns) {
    const t0 = performance.now();
    const res = await elder.req("/api/voice/turn", { method: "POST", headers: { ...json, "idempotency-key": `live-${id}-${++n}-${Date.now()}` }, body: JSON.stringify({ text }) });
    const turnMs = Math.round(performance.now() - t0);
    const body = await res.json();
    if (res.status !== 200 || body.status !== "ok") { items.push({ you: text, error: body.error?.message ?? `HTTP ${res.status}`, turnMs }); console.log(id, "ERROR", res.status, body.error?.message); break; }
    const item = { you: text, avoiceaway: body.reply, mode: body.mode, emotion: body.emotion, guidance: body.guidance, llmMs: body.latencyMs?.llm, turnMs };
    if (speak) {
      const s0 = performance.now();
      const a = await elder.req(`/api/voice/tts?turn=${body.turnId}`);
      if (a.status === 200) {
        const chunks = []; let first = null;
        const reader = a.body.getReader();
        for (;;) { const { done, value } = await reader.read(); if (done) break; first ??= Math.round(performance.now() - s0); chunks.push(Buffer.from(value)); }
        const audio = Buffer.concat(chunks);
        const file = `${id}-${n}.mp3`;
        writeFileSync(`${OUT}/${file}`, audio);
        Object.assign(item, { audio: file, source: a.headers.get("x-avoiceaway-audio"), ttsFirstByteMs: first, ttsTotalMs: Math.round(performance.now() - s0), audioKB: Math.round(audio.length / 1024) });
      } else item.ttsError = (await a.json().catch(() => ({}))).error?.message ?? `HTTP ${a.status}`;
    }
    items.push(item);
    console.log(id, n, `mode=${item.mode} emotion=${item.emotion} llm=${item.llmMs}ms ttsFirst=${item.ttsFirstByteMs ?? "-"}ms`, "|", item.avoiceaway?.slice(0, 80));
  }
  report.push({ id, title, items });
}
writeFileSync("docs/phase-reports/live-conversations.json", JSON.stringify({ ranAt: new Date().toISOString(), voice: "ElevenLabs Alice / eleven_v3_conversational", llm: "gemini", scenarios: report }, null, 2));

const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
writeFileSync(`${OUT}/index.html`, `<!doctype html><meta charset=utf-8><title>AVoiceAway live conversations</title>
<style>body{font:16px system-ui;max-width:820px;margin:2rem auto;padding:0 1rem}.t{border:1px solid #ccc;border-radius:8px;padding:.6rem .8rem;margin:.6rem 0}.you{color:#555}select{font:inherit;margin:.15rem}</style>
<h1>AVoiceAway live conversations</h1><p>Real replies and the real voice. Rate each spoken reply, then Copy.</p><div id=g></div><button onclick="cp()">Copy my ratings</button><pre id=o></pre>
<script>const R=${JSON.stringify(report)};const S=(n,o)=>'<select data-n="'+n+'"><option value="">'+n+'</option>'+o.map(x=>'<option>'+x+'</option>').join('')+'</select>';
const e=s=>String(s??'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[c]);
document.getElementById('g').innerHTML=R.map(s=>'<h2>'+s.title+'</h2>'+s.items.map((t,i)=>'<div class=t data-k="'+s.id+'-'+(i+1)+'"><div class=you>You: '+e(t.you)+'</div><div><b>AVoiceAway:</b> '+e(t.avoiceaway||t.error)+' <small>('+e(t.mode)+'/'+e(t.emotion)+')</small></div>'+(t.audio?'<audio controls preload=none src="'+t.audio+'"></audio><br>'+S('naturalness',[1,2,3,4,5])+S('warmth',[1,2,3,4,5])+S('right feeling',['yes','no'])+S('pronunciation',['good','odd','wrong'])+S('tag spoken aloud',['no','yes']):'')+'</div>').join('')).join('');
function cp(){const t=[...document.querySelectorAll('.t[data-k]')].filter(d=>d.querySelector('select')).map(d=>d.dataset.k+': '+[...d.querySelectorAll('select')].map(s=>s.dataset.n+'='+(s.value||'-')).join(', ')).join('\\n');navigator.clipboard.writeText(t);document.getElementById('o').textContent=t}</script>`);
console.log("page:", `${OUT}/index.html`);
