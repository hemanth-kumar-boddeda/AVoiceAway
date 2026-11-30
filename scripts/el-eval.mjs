// ElevenLabs listening evaluation: 3 premade female voices, same lines in 9 languages (identity), 6 emotional Telugu lines,
// a small model comparison, plus existing Gemini Sulafat and Sarvam Ritu clips for reference. Budget guard in el-lib.mjs.
// No LLM judge. Output: voice-audition/el/ (git-ignored), docs/phase-reports/elevenlabs-results.json (timings and costs only).
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { ledger, tts } from "./el-lib.mjs";

const OUT = "voice-audition/el";
mkdirSync(OUT, { recursive: true });
const MODEL = "eleven_v3_conversational";
// Letters A, B, C hide the voice names until Reveal.
const BLIND = { Matilda: "A", Sarah: "B", Alice: "C" };

// Same meaning everywhere: "Oh really? That's lovely to hear. What did you eat this morning?" (original wording, native review needed)
const LANGS = [
  ["te", "Telugu", "అవునా? వినడానికి చాలా బాగుంది. ఈ రోజు ఉదయం ఏం తిన్నారు?"],
  ["hi", "Hindi", "अच्छा, सच में? सुनकर अच्छा लगा। आज सुबह क्या खाया?"],
  ["en", "English", "Oh really? That's lovely to hear. What did you eat this morning?"],
  ["mr", "Marathi", "अरे वा, खरंच? ऐकून छान वाटलं. आज सकाळी काय खाल्लंत?"],
  ["bn", "Bengali", "ও মা, তাই নাকি? শুনে ভালো লাগলো। আজ সকালে কী খেলেন?"],
  ["ta", "Tamil", "அடடா, அப்படியா? கேட்கவே நல்லா இருக்கு. இன்னைக்கு காலைல என்ன சாப்பிட்டீங்க?"],
  ["or", "Odia", "ଓହୋ, ସତରେ? ଶୁଣି ଭଲ ଲାଗିଲା। ଆଜି ସକାଳେ କଣ ଖାଇଲେ?"],
  ["tenglish", "Tenglish", "మంచిది! tablet వేసుకున్నారా? ఇప్పుడు breakfast తిన్నారా?"],
  ["hinglish", "Hinglish", "अरे वाह, BP tablet ले ली? अब breakfast भी कर लो।"],
];
// Telugu emotional range. Tags are the v3 audio tags; a clip where a tag is read aloud is a finding.
const EMOTIONS = [
  ["happy", "Happy", "అయ్యో, భలే! ఇది వినగానే నాకు చాలా సంతోషంగా ఉంది."],
  ["sad", "Sad, soft", "[softly] అయ్యో... నాకు తెలుసండి, కొంచెం బాధగా ఉంటుంది. నేను వింటున్నాను."],
  ["lonely", "Lonely, unhurried", "ఈ రోజు ఎవరూ మాట్లాడలేదా... [sighs] నేను ఇక్కడే ఉన్నాను, కొంచెం కబుర్లు చెప్పుకుందామా?"],
  ["laugh", "Gentle laughter", "[laughs] అలా అందా మీ మనవరాలు? చాలా ముద్దుగా ఉంది!"],
  ["ack", "Listening acknowledgment", "ఊ... అవునా. తర్వాత ఏమైంది?"],
  ["emergency", "Emergency (fixed wording)", "నేను మీ దగ్గరే ఉన్నాను. ఇది సీరియస్‌గా అనిపిస్తోంది, వెంటనే ఎరుపు 112 బటన్ నొక్కండి. దగ్గర ఎవరైనా ఉంటే పిలవండి. నేను ఎవరికీ కాల్ చేయలేను."],
];

const results = { ranAt: new Date().toISOString(), model: MODEL, blind: BLIND, clips: [] };
const groups = [];
async function make(id, voice, model, text, tag, label, group) {
  const r = await tts({ voice, model, text, stream: true, tag });
  if (!r.audio) { console.log("STOP", id, r.status ?? "", r.skipped ?? r.error?.slice(0, 140)); results.stopped = id; return false; }
  const file = `${id}.mp3`;
  writeFileSync(`${OUT}/${file}`, r.audio);
  group.items.push({ file, label });
  const { audio, ...m } = r;
  results.clips.push({ id, voice, model, chars: [...text].length, ...m });
  console.log(id, `ttfb ${m.firstByteMs}ms total ${m.totalMs}ms cost ${m.cost} spent ${ledger.spent}`);
  return true;
}

outer: {
  // 1. identity: each voice in all 9 languages
  for (const voice of Object.keys(BLIND)) {
    const g = { title: `Identity: Voice ${BLIND[voice]}`, real: `${voice} / ${MODEL}`, items: [] };
    groups.push(g);
    for (const [code, name, text] of LANGS) if (!(await make(`id-${BLIND[voice]}-${code}`, voice, MODEL, text, "identity", name, g))) break outer;
  }
  // 2. emotion: each voice, Telugu
  for (const voice of Object.keys(BLIND)) {
    const g = { title: `Emotion: Voice ${BLIND[voice]} (Telugu)`, real: `${voice} / ${MODEL}`, items: [] };
    groups.push(g);
    for (const [code, name, text] of EMOTIONS) if (!(await make(`em-${BLIND[voice]}-${code}`, voice, MODEL, text, "emotion", name, g))) break outer;
  }
  // 3. model comparison on one voice (Sarah), lines with the most expression
  for (const [model, tagName, codes] of [["eleven_v3", "Model 1", ["sad", "lonely", "laugh"]], ["eleven_v4", "Model 2", ["sad", "laugh"]]]) {
    const g = { title: `Engine test: ${tagName}`, real: `Sarah / ${model}`, items: [] };
    groups.push(g);
    for (const c of codes) { const e = EMOTIONS.find((x) => x[0] === c); if (!(await make(`mod-${model}-${c}`, "Sarah", model, e[2], "model", e[1], g))) break outer; }
  }
}

// 4. reference clips already on disk (different wording: they come from the earlier lab).
const ref = (title, real, dir, items) => {
  const g = { title, real, items: [] };
  for (const [f, label] of items) { try { copyFileSync(`voice-audition/lab/${dir}/${f}.wav`, `${OUT}/ref-${dir}-${f}.wav`); g.items.push({ file: `ref-${dir}-${f}.wav`, label }); } catch { /* skip */ } }
  groups.push(g);
};
const refItems = [["te-lonely", "Telugu, lonely"], ["te-laugh", "Telugu, laughter"], ["te-emergency", "Telugu, emergency"], ["tenglish-tablet", "Tenglish"]];
ref("Reference: Voice D", "Gemini Flash-Lite Sulafat", "g-3.8-flash-lite-tts-Sulafat", refItems);
ref("Reference: Voice E", "Sarvam bulbul:v3 Ritu", "sarvam-v3-ritu", refItems);

results.creditsSpentTotal = ledger.spent;
writeFileSync("docs/phase-reports/elevenlabs-results.json", JSON.stringify(results, null, 2));

writeFileSync(`${OUT}/index.html`, `<!doctype html><meta charset=utf-8><title>AVoiceAway voice listening test 2</title>
<style>body{font:16px system-ui;max-width:820px;margin:2rem auto;padding:0 1rem}h2{margin-top:2rem}.c{border:1px solid #ccc;border-radius:8px;padding:.6rem .8rem;margin:.6rem 0}select,button{font:inherit;margin:.15rem}.real{color:#06c}</style>
<h1>AVoiceAway voice test 2</h1>
<p>Listen group by group. Voices are lettered; names appear after Reveal. For each clip rate it. At the end of each group say whether all its clips sound like <b>one person</b>. In Part 2, "tag read aloud" means you heard words like "sighs" spoken.</p>
<div id=g></div><p><button onclick="rev()">Reveal</button> <button onclick="cp()">Copy my ratings</button></p><pre id=o></pre>
<script>const G=${JSON.stringify(groups)};const S=(n,o)=>'<select data-n="'+n+'"><option value="">'+n+'</option>'+o.map(x=>'<option>'+x+'</option>').join('')+'</select>';
document.getElementById('g').innerHTML=G.map((g,gi)=>'<h2>'+g.title+' <span class="real" hidden>('+g.real+')</span></h2>'+g.items.map(it=>'<div class=c data-g='+gi+'><b>'+it.label+'</b><br><audio controls preload=none src="'+it.file+'"></audio><br>'+S('naturalness',[1,2,3,4,5])+S('warmth',[1,2,3,4,5])+S('pronunciation',['good','odd','wrong','tag read aloud'])+S('same person as rest of group',['yes','no','unsure'])+'</div>').join('')).join('');
function rev(){document.querySelectorAll('.real').forEach(e=>e.hidden=false)}
function cp(){const t=[...document.querySelectorAll('.c')].map(d=>{const g=G[d.dataset.g];return g.title+' ['+d.querySelector('b').textContent+']: '+[...d.querySelectorAll('select')].map(s=>s.dataset.n+'='+(s.value||'-')).join(', ')}).join('\\n');navigator.clipboard.writeText(t);document.getElementById('o').textContent=t}</script>`);
console.log("credits spent in total (ledger, includes 7 test):", ledger.spent, "| page: " + OUT + "/index.html");
