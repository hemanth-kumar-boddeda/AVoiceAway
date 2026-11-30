// Generates audio samples of AVoiceAway's candidate voices and a local page to compare them by ear.
//   node scripts/voice-audition.mjs                 → all 14 female bulbul:v3 voices
//   node scripts/voice-audition.mjs priya,ishita    → only these voices
// Reads SARVAM_API_KEY from the git-ignored .env (never printed). Output: voice-audition/ (git-ignored).
// Uses the same model, WAV format and default sample rate as the app, so what you hear is what AVoiceAway would say.
import { mkdirSync, writeFileSync } from "node:fs";

try {
  process.loadEnvFile(".env");
} catch {
  /* fall through to the key check */
}
const key = process.env.SARVAM_API_KEY?.trim();
if (!key) {
  console.error("SARVAM_API_KEY is not set (put it in .env).");
  process.exit(1);
}

// Female bulbul:v3 speakers, from Sarvam's docs (docs.sarvam.ai, checked 2026-11-27).
const FEMALE = ["ritu", "priya", "neha", "pooja", "simran", "kavya", "ishita", "shreya", "roopa", "tanya", "shruti", "suhani", "kavitha", "rupali"];
const voices = process.argv[2] ? process.argv[2].split(",").map((v) => v.trim().toLowerCase()).filter(Boolean) : FEMALE;

// Synthetic lines in the style AVoiceAway actually produces. "Lakshmi" is the synthetic demo name.
const LINES = [
  { id: "te-greet", lang: "te-IN", label: "Telugu greeting", text: "నమస్తే లక్ష్మి గారు, నేను సాథీని. ఈ రోజు మీరు ఎలా ఉన్నారు? మీ ఆరోగ్యం బాగుందా?" },
  { id: "te-greet-take2", lang: "te-IN", label: "Telugu greeting, second take (consistency)", text: "నమస్తే లక్ష్మి గారు, నేను సాథీని. ఈ రోజు మీరు ఎలా ఉన్నారు? మీ ఆరోగ్యం బాగుందా?" },
  { id: "te-mix", lang: "te-IN", label: "Telugu with English words (Tenglish)", text: "లక్ష్మి గారు, మీ morning BP tablet గురించి నేను ఇప్పుడు save చేయలేను. మీ family కి చెప్పండి." },
  { id: "te-112", lang: "te-IN", label: "Telugu emergency + the number 112", text: "లక్ష్మి గారు, వెంటనే ఎరుపు రంగు కాల్ 112 బటన్ నొక్కండి." },
  { id: "hi-greet", lang: "hi-IN", label: "Hindi, feminine verb forms", text: "नमस्ते लक्ष्मी जी, मैं साथी हूँ। मैं इसे अभी सेव नहीं कर सकती, इसलिए कृपया अपने परिवार को बताइए।" },
  { id: "hi-112", lang: "hi-IN", label: "Hindi emergency + the number 112", text: "लक्ष्मी जी, तुरंत लाल रंग का कॉल 112 बटन दबाइए।" },
  { id: "en-greet", lang: "en-IN", label: "Indian English", text: "Namaste Lakshmi garu, I'm AVoiceAway. I'm here with you. How are you feeling today?" },
];

const out = "voice-audition";
mkdirSync(out, { recursive: true });

async function synth(speaker, line) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const t0 = performance.now();
    const res = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: { "api-subscription-key": key, "content-type": "application/json" },
      body: JSON.stringify({ text: line.text, language_code: line.lang, model: "bulbul:v3", speaker, output_audio_codec: "wav" }),
    });
    const ms = Math.round(performance.now() - t0);
    if (res.status === 429 && attempt < 4) {
      await new Promise((r) => setTimeout(r, 2000 * attempt));
      continue;
    }
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const body = await res.json();
    const audio = body.audios?.[0];
    if (!audio) return { error: "no audio" };
    mkdirSync(`${out}/${speaker}`, { recursive: true });
    writeFileSync(`${out}/${speaker}/${line.id}.wav`, Buffer.from(audio, "base64"));
    return { ms };
  }
  return { error: "rate limited" };
}

const jobs = voices.flatMap((speaker) => LINES.map((line) => ({ speaker, line })));
const results = new Map(); // `${speaker}/${line.id}` → {ms}|{error}
let done = 0;
const queue = [...jobs];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const { speaker, line } = queue.shift();
      results.set(`${speaker}/${line.id}`, await synth(speaker, line));
      process.stdout.write(`\r${++done}/${jobs.length} samples`);
    }
  }),
);
console.log();

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const failed = [...results.entries()].filter(([, r]) => r.error);
const avg = (speaker) => {
  const ms = LINES.map((l) => results.get(`${speaker}/${l.id}`)?.ms).filter(Boolean);
  return ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null;
};

const rows = voices
  .map((speaker) => {
    const cells = LINES.map((line) => {
      const r = results.get(`${speaker}/${line.id}`);
      return `<td>${r.error ? `<em>failed: ${esc(r.error)}</em>` : `<audio controls preload="none" src="${speaker}/${line.id}.wav"></audio>`}</td>`;
    }).join("");
    return `<tr data-voice="${speaker}"><th scope="row"><strong>${speaker}</strong><br><small>avg ${avg(speaker) ?? "?"} ms per line</small><br>
      <label><input type="checkbox" class="short"> shortlist</label><br>
      <label>score <select class="score"><option value="">–</option>${[1, 2, 3, 4, 5].map((n) => `<option>${n}</option>`).join("")}</select></label></th>${cells}</tr>`;
  })
  .join("\n");

writeFileSync(
  `${out}/index.html`,
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>AVoiceAway voice audition</title>
<style>body{font:16px system-ui;margin:1rem;max-width:1500px}table{border-collapse:collapse}th,td{border:1px solid #bbb;padding:.5rem;vertical-align:top;text-align:left}thead th{background:#eee;position:sticky;top:0}audio{width:230px}small{color:#555}.line{font-size:.9rem;font-weight:400;max-width:230px}</style>
<h1>AVoiceAway voice audition</h1>
<p>Synthetic text only. All voices are Sarvam <code>bulbul:v3</code> (female per Sarvam's docs). Listen for: warmth, respectful tone, natural Telugu and Hindi, how the English words inside Telugu sound, whether <b>112</b> is read as "one one two", and whether the two Telugu greeting takes sound the same (consistency). Gender agreement is a property of the text, not the voice: once you choose, AVoiceAway's prompt will be set to speak as a woman.</p>
<p>To choose a voice: put <code>SARVAM_TTS_SPEAKER=name</code> in <code>.env</code> (or tell me the name).</p>
<p><button id="copy">Copy my shortlist</button> <output id="copied"></output></p>
<table><thead><tr><th>Voice</th>${LINES.map((l) => `<th><div class="line"><b>${esc(l.label)}</b><br><span lang="${l.lang}">${esc(l.text)}</span></div></th>`).join("")}</tr></thead>
<tbody>
${rows}
</tbody></table>
<script>
const KEY="avoiceaway-audition-v1",saved=JSON.parse(localStorage.getItem(KEY)||"{}");
document.querySelectorAll("tr[data-voice]").forEach(tr=>{const v=tr.dataset.voice,s=saved[v]||{};
 const c=tr.querySelector(".short"),sc=tr.querySelector(".score");c.checked=!!s.short;sc.value=s.score||"";
 const save=()=>{saved[v]={short:c.checked,score:sc.value};localStorage.setItem(KEY,JSON.stringify(saved))};c.onchange=sc.onchange=save});
document.getElementById("copy").onclick=async()=>{const t=Object.entries(saved).filter(([,s])=>s.short||s.score).map(([v,s])=>v+(s.score?" ("+s.score+"/5)":"")+(s.short?" *":"")).join(", ")||"(nothing selected)";
 try{await navigator.clipboard.writeText(t)}catch{}document.getElementById("copied").textContent=t};
</script></html>`,
);

console.log(`${jobs.length - failed.length}/${jobs.length} samples OK for ${voices.length} voices.`);
for (const [k, r] of failed) console.log(`  failed ${k}: ${r.error}`);
console.log(`Open: ${process.cwd().replace(/\\/g, "/")}/${out}/index.html`);
