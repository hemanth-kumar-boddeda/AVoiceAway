// V0 feasibility: can Gemini Flash-Lite TTS (Sulafat) be AVoiceAway's one voice? At most 6 Gemini requests, no retries.
//   node scripts/voice-v0.mjs
// Measures short-reply latency and streaming time-to-first-audio, makes 5 new clips (en, mr, bn, ta, or) with the same
// meaning and style, reuses 5 existing Sulafat clips (te x3, hi, tenglish), and writes a listening page.
// Stops at the first HTTP 429 and records it (never loops). Key from the git-ignored .env, never printed.
// Output: voice-audition/v0/ (git-ignored) and docs/phase-reports/voice-v0-results.json (timings only).
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";

try { process.loadEnvFile(".env"); } catch { /* key check below */ }
const key = process.env.GEMINI_API_KEY?.trim();
if (!key) { console.error("GEMINI_API_KEY must be set in .env."); process.exit(1); }
const G = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MODEL = "gemini-3.8-flash-lite-tts", VOICE = "Sulafat";
const OUT = "voice-audition/v0";
mkdirSync(OUT, { recursive: true });
const scrub = (s) => String(s).split(key).join("<key>").slice(0, 300);
const STYLE = "warm, caring, relaxed, like a kind younger friend";

// Same meaning in each language: "Oh really? That's lovely to hear. What did you eat this morning?"
const NEW = [
  { id: "en", lang: "English", stream: true, text: "Oh really? That's lovely to hear. What did you eat this morning?" },
  { id: "mr", lang: "Marathi", text: "अरे वा, खरंच? ऐकून छान वाटलं. आज सकाळी काय खाल्लंत?" },
  { id: "bn", lang: "Bengali", text: "ও মা, তাই নাকি? শুনে ভালো লাগলো। আজ সকালে কী খেলেন?" },
  { id: "ta", lang: "Tamil", text: "அடடா, அப்படியா? கேட்கவே நல்லா இருக்கு. இன்னைக்கு காலைல என்ன சாப்பிட்டீங்க?" },
  { id: "or", lang: "Odia", text: "ଓହୋ, ସତରେ? ଶୁଣି ଭଲ ଲାଗିଲା। ଆଜି ସକାଳେ କଣ ଖାଇଲେ?" },
];
const SHORT = { id: "te-short", lang: "Telugu (short)", text: "అవునా? ఈ రోజు ఏం చేశారు?" };
// Existing Sulafat clips from the earlier lab run (no new request): Telugu in three moods, Hindi, Tenglish.
const REUSED = [
  ["te-lonely", "Telugu, soft and slow"], ["te-laugh", "Telugu, amused"], ["te-emergency", "Telugu, calm emergency"],
  ["hi-headache", "Hindi, concerned"], ["tenglish-tablet", "Telugu-English mix, cheerful"],
];

const wav = (pcm, rate = 24000) => {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};
const body = (text, stream) => JSON.stringify({ model: MODEL, input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style: STYLE }] }] }], response_format: { type: "audio" }, generation_config: { speech_config: [{ voice: VOICE }] }, ...(stream ? { stream: true } : {}) });
const headers = { "x-goog-api-key": key, "content-type": "application/json", "Api-Revision": "2026-05-20" };
const findAudio = (n) => {
  if (!n || typeof n !== "object") return null;
  for (const v of Object.values(n)) {
    if (typeof v === "string" && v.length > 400 && /^[A-Za-z0-9+/=\s]+$/.test(v.slice(0, 200))) return v;
    const hit = findAudio(v);
    if (hit) return hit;
  }
  return null;
};
const seconds = (buf) => +(buf.length / 2 / 24000).toFixed(1);

const results = { ranAt: new Date().toISOString(), model: MODEL, voice: VOICE, requests: [], stoppedBy: null };
async function unary(c) {
  const t0 = performance.now();
  const res = await fetch(G, { method: "POST", headers, body: body(c.text, false) });
  const ms = Math.round(performance.now() - t0);
  if (!res.ok) return { id: c.id, ms, status: res.status, error: scrub(await res.text()) };
  const b64 = findAudio(await res.json());
  if (!b64) return { id: c.id, ms, status: 200, error: "no audio" };
  const raw = Buffer.from(b64, "base64"), file = raw.subarray(0, 4).toString("ascii") === "RIFF" ? raw : wav(raw);
  writeFileSync(`${OUT}/${c.id}.wav`, file);
  return { id: c.id, mode: "unary", ms, status: 200, bytes: file.length, audioS: seconds(file.subarray(44)), letters: [...c.text].filter((x) => /\p{L}/u.test(x)).length };
}
async function streamed(c) {
  const t0 = performance.now();
  const res = await fetch(G, { method: "POST", headers, body: body(c.text, true) });
  const headersMs = Math.round(performance.now() - t0);
  if (!res.ok) return { id: c.id, mode: "stream", headersMs, status: res.status, error: scrub(await res.text()) };
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "", firstAudioMs = null, totalMs = null, pcm = [], types = new Set();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const ev = buf.slice(0, i); buf = buf.slice(i + 2);
      const line = ev.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      try {
        const j = JSON.parse(line.slice(5));
        if (j.event_type) types.add(j.event_type);
        const b64 = findAudio(j);
        if (b64) { firstAudioMs ??= Math.round(performance.now() - t0); pcm.push(Buffer.from(b64, "base64")); }
      } catch { /* non-JSON keep-alive */ }
    }
  }
  totalMs = Math.round(performance.now() - t0);
  const raw = Buffer.concat(pcm);
  if (raw.length) writeFileSync(`${OUT}/${c.id}.wav`, wav(raw));
  return { id: c.id, mode: "stream", headersMs, firstAudioMs, totalMs, chunks: pcm.length, audioS: seconds(raw), eventTypes: [...types], status: 200, ...(raw.length ? {} : { error: "no audio chunks" }) };
}

// Order: cheapest informative first. Any 429 stops the whole run.
const plan = [() => unary(SHORT), () => streamed(NEW[0]), ...NEW.slice(1).map((c) => () => unary(c))];
for (const run of plan) {
  const r = await run();
  results.requests.push(r);
  console.log(JSON.stringify({ ...r, error: r.error ? r.error.slice(0, 120) : undefined }));
  if (r.status === 429) { results.stoppedBy = `HTTP 429 after ${results.requests.length - 1} successful request(s) this run`; break; }
}

// Listening page: 10 clips in a fixed shuffled order, language labels hidden until Reveal.
const clips = [...NEW.map((c) => ({ file: `${c.id}.wav`, label: c.lang })), { file: `${SHORT.id}.wav`, label: SHORT.lang }];
for (const [id, label] of REUSED) { try { copyFileSync(`voice-audition/lab/g-3.8-flash-lite-tts-Sulafat/${id}.wav`, `${OUT}/${id}.wav`); clips.push({ file: `${id}.wav`, label }); } catch { /* missing clip is skipped */ } }
const present = clips.filter((c) => { try { copyFileSync(`${OUT}/${c.file}`, `${OUT}/${c.file}`); return true; } catch { return false; } });
const order = present.map((c, i) => ({ c, k: (i * 7 + 3) % 11 })).sort((a, b) => a.k - b.k).map((x) => x.c);
writeFileSync(`${OUT}/index.html`, `<!doctype html><meta charset=utf-8><title>AVoiceAway voice identity test</title>
<style>body{font:16px system-ui;max-width:760px;margin:2rem auto;padding:0 1rem}.c{border:1px solid #ccc;border-radius:8px;padding:.8rem;margin:.8rem 0}select,button{font:inherit;margin:.2rem}</style>
<h1>Is this the same person?</h1><p>One voice, ten clips, different languages and moods. For each clip answer three things. Names stay hidden until Reveal.</p>
<div id=l></div><button onclick="rev()">Reveal languages</button> <button onclick="cp()">Copy my ratings</button><pre id=o></pre>
<script>const C=${JSON.stringify(order)};const S=(n,o)=>'<select data-n='+n+'><option value="">'+n+'</option>'+o.map(x=>'<option>'+x+'</option>').join('')+'</select>';
document.getElementById('l').innerHTML=C.map((c,i)=>'<div class=c><b>Clip '+(i+1)+'</b> <span class=lb hidden> ('+c.label+')</span><br><audio controls preload=none src="'+c.file+'"></audio><br>'+S('same person',['yes','no','unsure'])+S('naturalness',[1,2,3,4,5])+S('warmth',[1,2,3,4,5])+S('pronunciation',['good','odd','wrong'])+'</div>').join('');
function rev(){document.querySelectorAll('.lb').forEach(e=>e.hidden=false)}
function cp(){const t=[...document.querySelectorAll('.c')].map((d,i)=>'Clip '+(i+1)+' ['+C[i].label+']: '+[...d.querySelectorAll('select')].map(s=>s.dataset.n+'='+(s.value||'-')).join(', ')).join('\\n');navigator.clipboard.writeText(t);document.getElementById('o').textContent=t}</script>`);
writeFileSync("docs/phase-reports/voice-v0-results.json", JSON.stringify(results, null, 2));
console.log("done; page: " + OUT + "/index.html");
