// Compares AVoiceAway's v3 baseline voice (Ritu) with bulbul:v4-flash personas on the SAME companion-style lines.
//   node scripts/tts-compare.mjs
// Measures, per voice and line: REST latency, HTTP-streaming time to first audio byte, speaking rate and pause
// structure (from the WAV). Warmth and naturalness need human ears: it also writes voice-audition/compare/index.html.
// Reads SARVAM_API_KEY from the git-ignored .env (never printed). Output is git-ignored except the JSON summary.
import { mkdirSync, writeFileSync } from "node:fs";

try {
  process.loadEnvFile(".env");
} catch {
  /* key check below */
}
const key = process.env.SARVAM_API_KEY?.trim();
if (!key) {
  console.error("SARVAM_API_KEY is not set (put it in .env).");
  process.exit(1);
}

// Voice names are from Sarvam's docs (docs.sarvam.ai, checked 2026-11-27). v4-flash has no Ritu Telugu persona.
const CONFIGS = [
  { id: "v3-ritu", model: "bulbul:v3", speaker: "ritu", langs: ["te-IN", "hi-IN", "en-IN"], baseline: true },
  { id: "v3-kavitha", model: "bulbul:v3", speaker: "kavitha", langs: ["te-IN"] },
  { id: "v4-kavitha_te_conversation", model: "bulbul:v4-flash", speaker: "kavitha_te_conversation", langs: ["te-IN"] },
  { id: "v4-pooja_te_conversation", model: "bulbul:v4-flash", speaker: "pooja_te_conversation", langs: ["te-IN"] },
  { id: "v4-ritu_hi_conversation", model: "bulbul:v4-flash", speaker: "ritu_hi_conversation", langs: ["hi-IN"] },
  { id: "v4-ritu_hi_customer_warm", model: "bulbul:v4-flash", speaker: "ritu_hi_customer_warm", langs: ["hi-IN"] },
  { id: "v4-roopa_hi_companion", model: "bulbul:v4-flash", speaker: "roopa_hi_companion", langs: ["hi-IN"] },
  { id: "v4-shalini_hi_companion", model: "bulbul:v4-flash", speaker: "shalini_hi_companion", langs: ["hi-IN"] },
  { id: "v4-ishita_enhi_companion", model: "bulbul:v4-flash", speaker: "ishita_enhi_companion", langs: ["hi-IN"], mixOnly: true },
  { id: "v4-shalini_en_companion", model: "bulbul:v4-flash", speaker: "shalini_en_companion", langs: ["en-IN"] },
  { id: "v4-aparna_en_companion", model: "bulbul:v4-flash", speaker: "aparna_en_companion", langs: ["en-IN"] },
  { id: "v4-sanchita_en_companion", model: "bulbul:v4-flash", speaker: "sanchita_en_companion", langs: ["en-IN"] },
  { id: "v4-simran_en_conversation", model: "bulbul:v4-flash", speaker: "simran_en_conversation", langs: ["en-IN"] },
];

// Lines written in the style the new prompt asks for: short, everyday, one follow-up question. Synthetic.
const LINES = [
  { id: "te-follow", lang: "te-IN", text: "అయ్యో, తలనొప్పిగా ఉందా? ఎప్పటినుంచి అలా ఉంది?" },
  { id: "te-warm", lang: "te-IN", text: "మంచిది కదా. ఈ రోజు మీ morning tablet వేసుకున్నారా? ఇంకేమైనా విశేషాలు చెప్పండి." },
  { id: "te-112", lang: "te-IN", text: "ఇది సీరియస్ గా అనిపిస్తోంది. వెంటనే ఎరుపు రంగు కాల్ 112 బటన్ నొక్కండి." },
  { id: "hi-follow", lang: "hi-IN", text: "अरे, सिर में दर्द है क्या? कब से हो रहा है?" },
  { id: "hi-warm", lang: "hi-IN", text: "अच्छा लगा सुनकर। आज आपने नाश्ते में क्या खाया?" },
  { id: "hi-mix", lang: "hi-IN", mix: true, text: "अरे वाह, आपने BP tablet ले ली? Good, तो आज का breakfast भी हो गया?" },
  { id: "en-follow", lang: "en-IN", text: "Oh no, a headache? Since when has it been bothering you?" },
  { id: "en-warm", lang: "en-IN", text: "That's good to hear. Did you have your breakfast today? Tell me what you ate." },
];

const out = "voice-audition/compare";
mkdirSync(out, { recursive: true });
const H = { "api-subscription-key": key, "content-type": "application/json" };
const body = (c, line, extra = {}) => JSON.stringify({ text: line.text, language_code: line.lang, model: c.model, speaker: c.speaker, enable_preprocessing: true, ...extra });

async function rest(c, line) {
  const t0 = performance.now();
  const res = await fetch("https://api.sarvam.ai/text-to-speech", { method: "POST", headers: H, body: body(c, line, { output_audio_codec: "wav" }) });
  const ms = Math.round(performance.now() - t0);
  if (!res.ok) return { error: `HTTP ${res.status}`, ms };
  const audio = (await res.json()).audios?.[0];
  return audio ? { ms, wav: Buffer.from(audio, "base64") } : { error: "no audio", ms };
}

async function stream(c, line) {
  const t0 = performance.now();
  const res = await fetch("https://api.sarvam.ai/text-to-speech/stream", { method: "POST", headers: H, body: body(c, line, { output_audio_codec: "mp3", speech_sample_rate: 22050 }) });
  if (!res.ok) return { error: `HTTP ${res.status}` };
  const reader = res.body.getReader();
  let first = null, bytes = 0, chunks = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (first === null) first = Math.round(performance.now() - t0);
    bytes += value.length;
    chunks++;
  }
  return { ttfbMs: first, totalMs: Math.round(performance.now() - t0), bytes, chunks };
}

// Speaking rate and pause structure from a 16-bit PCM WAV: 20 ms frames, silence = more than 30 dB below the loudest frame.
function analyse(wav, text) {
  let o = 12, fmt, data;
  while (o + 8 <= wav.length) {
    const id = wav.toString("ascii", o, o + 4), size = wav.readUInt32LE(o + 4);
    if (id === "fmt ") fmt = { ch: wav.readUInt16LE(o + 10), rate: wav.readUInt32LE(o + 12), bits: wav.readUInt16LE(o + 22) };
    if (id === "data") { data = wav.subarray(o + 8, o + 8 + Math.min(size, wav.length - o - 8)); break; }
    o += 8 + size + (size % 2);
  }
  if (!fmt || !data || fmt.bits !== 16) return null;
  const step = Math.round(fmt.rate * 0.02) * fmt.ch, frames = [];
  for (let i = 0; i + step <= data.length / 2; i += step) {
    let s = 0;
    for (let j = 0; j < step; j += fmt.ch) s += (data.readInt16LE((i + j) * 2) / 32768) ** 2;
    frames.push(Math.sqrt(s / (step / fmt.ch)));
  }
  const peak = Math.max(...frames), thr = peak * Math.pow(10, -30 / 20);
  const lead = frames.findIndex((r) => r > thr), trail = frames.length - 1 - [...frames].reverse().findIndex((r) => r > thr);
  let run = 0, pauses = 0, pauseFrames = 0, longest = 0;
  for (let i = Math.max(lead, 0); i <= trail; i++) {
    if (frames[i] <= thr) run++;
    else { if (run >= 10) { pauses++; pauseFrames += run; longest = Math.max(longest, run); } run = 0; }
  }
  const duration = data.length / 2 / fmt.ch / fmt.rate, speech = (trail - lead + 1) * 0.02;
  const letters = [...text].filter((c) => /\p{L}/u.test(c)).length;
  return { durationS: +duration.toFixed(2), sampleRate: fmt.rate, lettersPerSecond: +(letters / speech).toFixed(1), pausesOver200ms: pauses, pauseShare: +((pauseFrames * 0.02) / speech).toFixed(2), longestPauseMs: longest * 20 };
}

const jobs = CONFIGS.flatMap((c) => LINES.filter((l) => c.langs.includes(l.lang) && (c.mixOnly ? l.mix : !l.mix || c.baseline)).map((line) => ({ c, line })));
const results = [];
let done = 0;
const queue = [...jobs];
await Promise.all(
  Array.from({ length: 2 }, async () => {
    while (queue.length) {
      const { c, line } = queue.shift();
      const r = await rest(c, line);
      const s = await stream(c, line);
      if (r.wav) { mkdirSync(`${out}/${c.id}`, { recursive: true }); writeFileSync(`${out}/${c.id}/${line.id}.wav`, r.wav); }
      results.push({ voice: c.id, model: c.model, speaker: c.speaker, line: line.id, restMs: r.ms, restError: r.error, ...(r.wav ? analyse(r.wav, line.text) : {}), stream: s });
      process.stdout.write(`\r${++done}/${jobs.length}`);
    }
  }),
);
console.log();

const median = (xs) => { const a = xs.filter((x) => typeof x === "number").sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
const summary = CONFIGS.map((c) => {
  const rs = results.filter((r) => r.voice === c.id);
  return { voice: c.id, model: c.model, lines: rs.length, failed: rs.filter((r) => r.restError || r.stream?.error).map((r) => `${r.line}: ${r.restError || r.stream.error}`), restMedianMs: median(rs.map((r) => r.restMs)), streamTtfbMedianMs: median(rs.map((r) => r.stream?.ttfbMs)), streamTotalMedianMs: median(rs.map((r) => r.stream?.totalMs)), lettersPerSecondMedian: median(rs.map((r) => r.lettersPerSecond)), pausesPerLineMedian: median(rs.map((r) => r.pausesOver200ms)), pauseShareMedian: median(rs.map((r) => r.pauseShare)) };
});
writeFileSync("docs/phase-reports/tts-comparison.json", JSON.stringify({ ranAt: new Date().toISOString(), note: "Synthetic lines. Latency is Sarvam API round trip from this machine. Warmth and naturalness are NOT measured here: they need human listening.", summary, results }, null, 1));

const esc = (s) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
const rows = CONFIGS.map((c) => {
  const s = summary.find((x) => x.voice === c.id);
  const cells = LINES.map((l) => results.some((r) => r.voice === c.id && r.line === l.id && !r.restError) ? `<td><audio controls preload="none" src="${c.id}/${l.id}.wav"></audio></td>` : "<td></td>").join("");
  return `<tr data-voice="${c.id}"><th scope="row"><b>${c.id}</b>${c.baseline ? " (BASELINE)" : ""}<br><small>${s.model}<br>REST median ${s.restMedianMs} ms · stream first byte ${s.streamTtfbMedianMs} ms<br>${s.lettersPerSecondMedian} letters/s · ${s.pausesPerLineMedian} pauses/line</small><br><label><input type="checkbox" class="short"> shortlist</label> <label>score <select class="score"><option value="">–</option>${[1, 2, 3, 4, 5].map((n) => `<option>${n}</option>`).join("")}</select></label></th>${cells}</tr>`;
}).join("\n");
writeFileSync(`${out}/index.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><title>AVoiceAway voice comparison: Ritu v3 vs v4-flash</title>
<style>body{font:16px system-ui;margin:1rem;max-width:1700px}table{border-collapse:collapse}th,td{border:1px solid #bbb;padding:.5rem;vertical-align:top;text-align:left}thead th{background:#eee;position:sticky;top:0}audio{width:210px}small{color:#555}.l{font-weight:400;max-width:210px;font-size:.9rem}</style>
<h1>Ritu (v3 baseline) vs bulbul:v4-flash personas</h1>
<p>Same synthetic lines, same speaking style the new prompt produces. <b>Judge by ear</b>: warmth, natural pauses, prosody, pronunciation of the English words and of "112". The numbers under each voice are measured, not opinions. Ritu has no Telugu persona in v4-flash, so for Telugu the v3 Ritu is compared with Kavitha and Pooja.</p>
<table><thead><tr><th>Voice</th>${LINES.map((l) => `<th><div class="l"><span lang="${l.lang}">${esc(l.text)}</span></div></th>`).join("")}</tr></thead><tbody>
${rows}
</tbody></table>
<script>const K="avoiceaway-compare-v1",S=JSON.parse(localStorage.getItem(K)||"{}");document.querySelectorAll("tr[data-voice]").forEach(t=>{const v=t.dataset.voice,s=S[v]||{},c=t.querySelector(".short"),q=t.querySelector(".score");c.checked=!!s.short;q.value=s.score||"";c.onchange=q.onchange=()=>{S[v]={short:c.checked,score:q.value};localStorage.setItem(K,JSON.stringify(S))}})</script></html>`);

console.table(summary.map((s) => ({ voice: s.voice, restMs: s.restMedianMs, firstByteMs: s.streamTtfbMedianMs, streamTotalMs: s.streamTotalMedianMs, lettersPerS: s.lettersPerSecondMedian, pauses: s.pausesPerLineMedian, failed: s.failed.length })));
for (const s of summary) if (s.failed.length) console.log(`${s.voice} failures: ${s.failed.join("; ")}`);
console.log(`Open: ${process.cwd().replace(/\\/g, "/")}/${out}/index.html`);
