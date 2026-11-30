// Emergency guidance audio, in AVoiceAway's one voice (ElevenLabs Alice, eleven_v3_conversational).
//   node scripts/voice-cache.mjs candidates            make pronunciation variants of "112" to listen to (about 380 credits)
//   node scripts/voice-cache.mjs approve te=words hi=words en=words
//                                                      after listening: store the chosen variants as approved recordings
// The words are the fixed text in src/server/voice/urgent.ts (never model output). A recording is only used by the app
// when its manifest entry says approved: true, which this command sets. Credits are counted from the response header
// and capped by EL_BUDGET (see el-lib.mjs). Output: voice-audition/el/emergency/ (candidates, git-ignored) and
// assets/voice/cache/ (approved clips and manifest).
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const mode = process.argv[2];
const OUT = "voice-audition/el/emergency";
const CACHE = "assets/voice/cache";
const SPEED = 0.9;

// Read the fixed replies straight from the app's source so the two can never drift apart.
const src = readFileSync("src/server/voice/urgent.ts", "utf8");
const block = src.slice(src.indexOf("const REPLIES"), src.indexOf("};", src.indexOf("const REPLIES")));
const REPLIES = Object.fromEntries([...block.matchAll(/"([a-z]{2}-IN)":\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => [m[1], m[2].replace(/\\'/g, "'")]));
const key = (text) => createHash("sha256").update(text.normalize("NFC")).digest("hex").slice(0, 16);

// Variants of how "112" is said, per language. "digits" is what failed in the first listening test.
const VARIANTS = {
  "te-IN": { digits: "112", words: "ఒకటి ఒకటి రెండు", english: "వన్ వన్ టూ" },
  "hi-IN": { digits: "112", words: "एक एक दो" },
  "en-IN": { words: "one one two" },
};
const spoken = (lang, variant) => REPLIES[lang].replace("112", VARIANTS[lang][variant]);
const short = { "te-IN": "te", "hi-IN": "hi", "en-IN": "en" };

if (mode === "candidates") {
  const { tts, ledger } = await import("./el-lib.mjs");
  mkdirSync(OUT, { recursive: true });
  const made = [];
  for (const [lang, variants] of Object.entries(VARIANTS)) {
    for (const variant of Object.keys(variants)) {
      const r = await tts({ voice: "Alice", model: "eleven_v3_conversational", text: spoken(lang, variant), stream: true, settings: { speed: SPEED }, tag: "emergency-candidate" });
      if (!r.audio) { console.log("STOP", lang, variant, r.skipped ?? r.error?.slice(0, 160)); break; }
      writeFileSync(`${OUT}/${short[lang]}-${variant}.mp3`, r.audio);
      made.push({ lang, variant, file: `${short[lang]}-${variant}.mp3`, cost: r.cost, firstByteMs: r.firstByteMs, totalMs: r.totalMs });
      console.log(lang, variant, `cost ${r.cost} ttfb ${r.firstByteMs}ms total ${r.totalMs}ms spent ${ledger.spent}`);
    }
  }
  writeFileSync(`${OUT}/index.html`, `<!doctype html><meta charset=utf-8><title>Emergency pronunciation</title>
<style>body{font:16px system-ui;max-width:760px;margin:2rem auto;padding:0 1rem}.c{border:1px solid #ccc;border-radius:8px;padding:.6rem;margin:.6rem 0}select{font:inherit;margin:.15rem}</style>
<h1>Emergency guidance: how should "112" sound?</h1><p>Same words, same voice. Rate each clip; Copy at the end.</p><div id=g></div><button onclick="cp()">Copy my ratings</button><pre id=o></pre>
<script>const C=${JSON.stringify(made)};const S=(n,o)=>'<select data-n="'+n+'"><option value="">'+n+'</option>'+o.map(x=>'<option>'+x+'</option>').join('')+'</select>';
document.getElementById('g').innerHTML=C.map(c=>'<div class=c><b>'+c.lang+' / '+c.variant+'</b><br><audio controls preload=none src="'+c.file+'"></audio><br>'+S('112 said correctly',['yes','no','unsure'])+S('calm and caring',[1,2,3,4,5])+S('clear to follow',[1,2,3,4,5])+S('other words wrong',['none','some'])+'</div>').join('');
function cp(){const t=[...document.querySelectorAll('.c')].map((d,i)=>C[i].lang+'/'+C[i].variant+': '+[...d.querySelectorAll('select')].map(s=>s.dataset.n+'='+(s.value||'-')).join(', ')).join('\\n');navigator.clipboard.writeText(t);document.getElementById('o').textContent=t}</script>`);
  writeFileSync(`${OUT}/results.json`, JSON.stringify(made, null, 2));
  console.log("page:", `${OUT}/index.html`);
} else if (mode === "approve") {
  mkdirSync(CACHE, { recursive: true });
  const choices = Object.fromEntries(process.argv.slice(3).map((a) => a.split("=")));
  const clips = [];
  for (const [lang, variants] of Object.entries(VARIANTS)) {
    const variant = choices[short[lang]];
    if (!variant || !(variant in variants)) { console.error(`choose a variant for ${short[lang]}: ${Object.keys(variants).join("|")}`); process.exit(1); }
    const file = `emergency-${short[lang]}.mp3`;
    copyFileSync(`${OUT}/${short[lang]}-${variant}.mp3`, `${CACHE}/${file}`);
    clips.push({ id: `emergency-${short[lang]}`, language: lang, key: key(REPLIES[lang]), file, variant, approved: true, approvedAt: new Date().toISOString() });
  }
  writeFileSync(`${CACHE}/manifest.json`, JSON.stringify({ voice: "ElevenLabs Alice (Xb7hH8MSUJpSbSDYk0k2)", model: "eleven_v3_conversational", note: "Prerecorded fixed emergency guidance, approved by a person after listening. Generated with ElevenLabs free-tier credits: attribution to ElevenLabs required, non-commercial use.", clips }, null, 2));
  console.log("approved:", clips.map((c) => `${c.id}=${c.variant}`).join(", "));
} else {
  console.error("usage: node scripts/voice-cache.mjs candidates | approve te=<variant> hi=<variant> en=<variant>");
  process.exit(1);
}
