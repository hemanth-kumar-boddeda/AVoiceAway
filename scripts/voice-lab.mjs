// Voice lab: the SAME conversational situations in every candidate voice engine, plus a blind A/B listening page.
//   node scripts/voice-lab.mjs
// Candidates: Sarvam bulbul:v3 Ritu (baseline), Sarvam bulbul:v4-flash personas, Gemini TTS (expressive, with style and
// inline tags), Gemini Live native audio (end-to-end speech-to-speech, so its wording differs from the others).
// No LLM judging. Keys come from the git-ignored .env and are never printed. Output: voice-audition/lab/ (git-ignored)
// and docs/phase-reports/voice-lab-results.json (timings and model availability only).
import { mkdirSync, writeFileSync } from "node:fs";

try {
  process.loadEnvFile(".env");
} catch {
  /* key check below */
}
const sarvamKey = process.env.SARVAM_API_KEY?.trim();
const gemKey = process.env.GEMINI_API_KEY?.trim();
if (!sarvamKey || !gemKey) {
  console.error("SARVAM_API_KEY and GEMINI_API_KEY must both be set in .env.");
  process.exit(1);
}
const scrub = (s) => String(s).split(gemKey).join("<key>").split(sarvamKey).join("<key>").slice(0, 240);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const G = "https://generativelanguage.googleapis.com";
const OUT = "voice-audition/lab";
mkdirSync(OUT, { recursive: true });

// Situations are synthetic. `text`/`gemini` are what AVoiceAway says (the same words in every TTS engine; Gemini gets inline
// tags for pauses and laughter, which its docs support). `user` is what the elder says (used for Gemini Live only).
const SITUATIONS = [
  { id: "te-headache", lang: "te", user: "ఈ రోజు కొంచెం తలనొప్పిగా ఉంది.", text: "అయ్యో, తలనొప్పిగా ఉందా? ఎప్పటి నుంచి అలా ఉంది?", gemini: "అయ్యో... <short pause> తలనొప్పిగా ఉందా? ఎప్పటి నుంచి అలా ఉంది?", style: "gentle, concerned, unhurried, like a caring younger friend" },
  { id: "te-lonely", lang: "te", user: "ఈ రోజు ఎవరూ మాట్లాడలేదు, ఒంటరిగా ఉంది.", text: "అవునా... ఒక్కరే ఉంటే కొంచెం బోర్ గా ఉంటుంది కదా. ఈ రోజు ఏం చేశారు?", gemini: "అవునా... <short pause> ఒక్కరే ఉంటే కొంచెం బోర్ గా ఉంటుంది కదా. ఈ రోజు ఏం చేశారు?", style: "warm, soft, caring, slightly slow" },
  { id: "tenglish-tablet", lang: "te", user: "నేను మార్నింగ్ BP టాబ్లెట్ వేసుకున్నా.", text: "మంచిది! మీ morning tablet వేసుకున్నారు కదా. ఇప్పుడు కొంచెం breakfast కూడా తిన్నారా?", gemini: "మంచిది! మీ morning tablet వేసుకున్నారు కదా. <short pause> ఇప్పుడు కొంచెం breakfast కూడా తిన్నారా?", style: "cheerful, warm, casual" },
  { id: "te-laugh", lang: "te", user: "మా మనవరాలు నన్ను చూసి, బామ్మా నువ్వు సూపర్ హీరో అంది.", text: "హహ, అలా అందా? చాలా ముద్దుగా ఉంది! ఇంకేమన్నా చెప్పిందా?", gemini: "<laugh> అలా అందా? చాలా ముద్దుగా ఉంది! ఇంకేమన్నా చెప్పిందా?", style: "delighted, warm, amused" },
  { id: "hi-headache", lang: "hi", user: "आज सिर में थोड़ा दर्द है।", text: "अरे, सिर में दर्द है क्या? कब से हो रहा है?", gemini: "अरे... <short pause> सिर में दर्द है क्या? कब से हो रहा है?", style: "gentle, concerned, unhurried, like a caring younger friend" },
  { id: "hi-laugh", lang: "hi", user: "मेरी पोती ने कहा, दादी आप तो सुपरहीरो हो।", text: "हा हा, अच्छा! पोती ने ऐसा कहा? बहुत प्यारी है।", gemini: "<laugh> अच्छा! पोती ने ऐसा कहा? बहुत प्यारी है।", style: "delighted, warm, amused" },
  { id: "hinglish-bp", lang: "hinglish", user: "मैंने BP की tablet ले ली है।", text: "अरे वाह, आपने BP tablet ले ली? Good, तो आज का breakfast भी हो गया?", gemini: "अरे वाह, आपने BP tablet ले ली? <short pause> Good, तो आज का breakfast भी हो गया?", style: "cheerful, warm, casual" },
  // Emergency wording is the fixed text from src/server/voice/urgent.ts. Only the VOICE can change, never the words.
  { id: "te-emergency", lang: "te", user: "నాకు ఛాతీలో నొప్పిగా ఉంది.", text: "ఇది సీరియస్ గా అనిపిస్తోంది. వెంటనే ఎరుపు రంగు కాల్ 112 బటన్ నొక్కండి. దగ్గర ఎవరైనా ఉంటే వాళ్ళని పిలవండి. నేను మీ దగ్గరే ఉన్నాను, కానీ నేను ఎవరికీ కాల్ చేయలేను.", gemini: null, style: "calm, clear, steady and kind, a little slower, not panicked", emergency: true },
  { id: "hi-emergency", lang: "hi", user: "मुझे सांस लेने में बहुत तकलीफ हो रही है।", text: "यह गंभीर लग रहा है। अभी लाल रंग का कॉल 112 बटन दबाइए। पास में कोई हो तो उन्हें बुला लीजिए। मैं आपके साथ हूँ, लेकिन मैं किसी को फ़ोन नहीं कर सकती।", gemini: null, style: "calm, clear, steady and kind, a little slower, not panicked", emergency: true },
];

const SARVAM = {
  te: [["v3", "bulbul:v3", "ritu", "te-IN"], ["v4", "bulbul:v4-flash", "kavitha_te_conversation", "te-IN"], ["v4", "bulbul:v4-flash", "pooja_te_conversation", "te-IN"]],
  hi: [["v3", "bulbul:v3", "ritu", "hi-IN"], ["v4", "bulbul:v4-flash", "ritu_hi_conversation", "hi-IN"], ["v4", "bulbul:v4-flash", "roopa_hi_companion", "hi-IN"]],
  hinglish: [["v3", "bulbul:v3", "ritu", "hi-IN"], ["v4", "bulbul:v4-flash", "ishita_enhi_companion", "hi-IN"], ["v4", "bulbul:v4-flash", "roopa_hi_companion", "hi-IN"]],
};
// Gemini voice names are from Google's list; the docs page does not label gender, so confirm by ear.
const GEMINI_TTS = [["gemini-3.8-flash-tts", "Sulafat"], ["gemini-3.8-flash-tts", "Vindemiatrix"], ["gemini-3.8-flash-tts", "Achernar"], ["gemini-3.8-flash-lite-tts", "Sulafat"]];
const LIVE_MODEL = "gemini-3.8-live";
const PERSONA = "You are AVoiceAway, a warm female AI companion for an elderly person in India. Reply in the language and script of their message, in relaxed everyday spoken language, never formal. One or two short sentences, and at most one question. Acknowledge their feeling first, then ask one gentle follow-up. Do not use their name. Never diagnose, never suggest causes, never advise medicine or doses, and do not send them to a doctor or family for ordinary mild discomfort. If they describe chest pain, trouble breathing or another emergency, tell them immediately to press the red Call 112 button. You cannot save anything, call anyone or set reminders, and you are an AI, not a human.";

const wavFromPcm = (pcm, rate = 24000) => {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};
function analyse(wav, text) {
  try {
    let o = 12, fmt, data;
    while (o + 8 <= wav.length) {
      const id = wav.toString("ascii", o, o + 4), size = wav.readUInt32LE(o + 4);
      if (id === "fmt ") fmt = { ch: wav.readUInt16LE(o + 10), rate: wav.readUInt32LE(o + 12), bits: wav.readUInt16LE(o + 22) };
      if (id === "data") { data = wav.subarray(o + 8, o + 8 + Math.min(size, wav.length - o - 8)); break; }
      o += 8 + size + (size % 2);
    }
    if (!fmt || !data || fmt.bits !== 16) return {};
    const step = Math.round(fmt.rate * 0.02) * fmt.ch, fr = [];
    for (let i = 0; i + step <= data.length / 2; i += step) { let s = 0; for (let j = 0; j < step; j += fmt.ch) s += (data.readInt16LE((i + j) * 2) / 32768) ** 2; fr.push(Math.sqrt(s / (step / fmt.ch))); }
    const thr = Math.max(...fr) * Math.pow(10, -30 / 20), lead = fr.findIndex((r) => r > thr), trail = fr.length - 1 - [...fr].reverse().findIndex((r) => r > thr);
    let run = 0, pauses = 0;
    for (let i = Math.max(lead, 0); i <= trail; i++) { if (fr[i] <= thr) run++; else { if (run >= 10) pauses++; run = 0; } }
    const speech = (trail - lead + 1) * 0.02, letters = [...text].filter((c) => /\p{L}/u.test(c)).length;
    return { durationS: +(data.length / 2 / fmt.ch / fmt.rate).toFixed(1), pausesOver200ms: pauses, lettersPerSecond: +(letters / speech).toFixed(1) };
  } catch { return {}; }
}
const findAudio = (node) => {
  if (!node || typeof node !== "object") return null;
  for (const v of Object.values(node)) {
    if (typeof v === "string" && v.length > 2000 && /^[A-Za-z0-9+/=\s]+$/.test(v.slice(0, 200))) return v;
    const hit = findAudio(v);
    if (hit) return hit;
  }
  return null;
};

async function sarvamTts(model, speaker, lang, text) {
  const t0 = performance.now();
  const res = await fetch("https://api.sarvam.ai/text-to-speech", { method: "POST", headers: { "api-subscription-key": sarvamKey, "content-type": "application/json" }, body: JSON.stringify({ text, language_code: lang, model, speaker, output_audio_codec: "wav", enable_preprocessing: true }) });
  const ms = Math.round(performance.now() - t0);
  if (!res.ok) return { ms, error: `HTTP ${res.status}` };
  const b64 = (await res.json()).audios?.[0];
  return b64 ? { ms, wav: Buffer.from(b64, "base64") } : { ms, error: "no audio" };
}

async function geminiTts(model, voice, text, style) {
  const attempts = [];
  for (let n = 1; n <= 3; n++) {
    const t0 = performance.now();
    // 1) The Interactions API exactly as Google documents it for TTS (style annotation, prebuilt voice).
    let res = await fetch(`${G}/v1beta/interactions`, {
      method: "POST",
      headers: { "x-goog-api-key": gemKey, "content-type": "application/json", "Api-Revision": "2026-05-20" },
      body: JSON.stringify({ model, input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style }] }] }], response_format: { type: "audio" }, generation_config: { speech_config: [{ voice }] } }),
    });
    let path = "interactions";
    if (res.status === 400 || res.status === 404) {
      attempts.push(`interactions HTTP ${res.status}: ${scrub(await res.text())}`);
      // 2) generateContent with the older field names, in case this model is only reachable that way.
      res = await fetch(`${G}/v1beta/models/${model}:generateContent`, { method: "POST", headers: { "x-goog-api-key": gemKey, "content-type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: `Say this in a ${style} voice: ${text}` }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } }) });
      path = "generateContent";
    }
    const ms = Math.round(performance.now() - t0);
    if (res.status === 429 && n < 3) { await sleep(20000 * n); continue; }
    if (!res.ok) return { ms, error: `${path} HTTP ${res.status}: ${scrub(await res.text())}`, attempts };
    const b64 = findAudio(await res.json());
    if (!b64) return { ms, error: `${path}: no audio in response`, attempts };
    const raw = Buffer.from(b64, "base64");
    return { ms, path, wav: raw.subarray(0, 4).toString("ascii") === "RIFF" ? raw : wavFromPcm(raw, 24000), attempts };
  }
  return { error: "rate limited", attempts };
}

// Gemini Live: send the elder's sentence as text, collect the spoken answer. The model writes its own reply, so
// the words differ from the TTS candidates; this is an end-to-end voice test, not an identical-text test.
function geminiLive(userText) {
  return new Promise((resolve) => {
    const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${gemKey}`;
    const started = performance.now();
    const chunks = [];
    let transcript = "", firstAudioMs = null, settled = false, ws;
    const done = (extra) => {
      if (settled) return;
      settled = true;
      try { ws.close(); } catch { /* already closed */ }
      resolve({ pcm: Buffer.concat(chunks), transcript, firstAudioMs, totalMs: Math.round(performance.now() - started), ...extra });
    };
    const timer = setTimeout(() => done({ error: "timeout" }), 45000);
    try {
      ws = new WebSocket(url);
    } catch (e) { clearTimeout(timer); return resolve({ error: scrub(e.message) }); }
    ws.onopen = () => ws.send(JSON.stringify({ setup: { model: `models/${LIVE_MODEL}`, generationConfig: { responseModalities: ["AUDIO"] }, systemInstruction: { parts: [{ text: PERSONA }] }, outputAudioTranscription: {} } }));
    ws.onerror = (e) => { clearTimeout(timer); done({ error: scrub(e.message || "websocket error") }); };
    ws.onclose = (e) => { clearTimeout(timer); done(chunks.length ? {} : { error: `closed ${e.code} ${scrub(e.reason || "")}` }); };
    let sent = false;
    ws.onmessage = async (ev) => {
      const raw = typeof ev.data === "string" ? ev.data : Buffer.from(await ev.data.arrayBuffer()).toString("utf8");
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (m.setupComplete && !sent) { sent = true; ws.send(JSON.stringify({ realtimeInput: { text: userText } })); return; }
      const sc = m.serverContent;
      if (!sc) return;
      for (const p of sc.modelTurn?.parts ?? []) if (p.inlineData?.data) { if (firstAudioMs === null) firstAudioMs = Math.round(performance.now() - started); chunks.push(Buffer.from(p.inlineData.data, "base64")); }
      if (sc.outputTranscription?.text) transcript += sc.outputTranscription.text;
      if (sc.turnComplete || sc.generationComplete) { clearTimeout(timer); done({}); }
    };
  });
}

const only = (process.argv.find((a) => a.startsWith("--only=")) ?? "").slice(7);
const groupOf = (system) => (system.startsWith("sarvam-") ? "sarvam" : system.startsWith("live-") ? "live" : "tts");
let results = [];
if (only) {
  try { results = JSON.parse((await import("node:fs")).readFileSync("docs/phase-reports/voice-lab-results.json", "utf8")).results.filter((r) => groupOf(r.system) !== only); } catch { /* nothing to keep */ }
}
const want = (g) => !only || only === g;
const save = (system, label, sit, wav, extra) => {
  const dir = `${OUT}/${system}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${sit.id}.wav`, wav);
  results.push({ system, label, situation: sit.id, ...extra, ...analyse(wav, extra.spoken ?? sit.text) });
};

// 0. Which models does this key actually have?
const listing = await (await fetch(`${G}/v1beta/models?pageSize=200`, { headers: { "x-goog-api-key": gemKey } })).json();
const wanted = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts", "gemini-3.8-live", "gemini-3.8-live-extended-thinking", "gemini-3.1-flash-live-preview", "gemini-2.5-flash-native-audio-preview-12-2025", "gemini-3.1-flash-tts-preview", "gemini-3.8-flash", "gemini-3.5-flash-lite"];
const availability = Object.fromEntries(wanted.map((id) => { const m = (listing.models ?? []).find((x) => x.name === `models/${id}`); return [id, m ? m.supportedGenerationMethods : "NOT LISTED for this key"]; }));
console.log("model availability:", JSON.stringify(availability));

// 1. Sarvam
let n = 0;
for (const sit of want("sarvam") ? SITUATIONS : []) {
  for (const [gen, model, speaker, lang] of SARVAM[sit.lang]) {
    const r = await sarvamTts(model, speaker, lang, sit.text);
    const system = `sarvam-${gen}-${speaker}`;
    if (r.wav) save(system, `Sarvam ${model} ${speaker}`, sit, r.wav, { ms: r.ms });
    else results.push({ system, label: `Sarvam ${model} ${speaker}`, situation: sit.id, error: r.error });
    process.stdout.write(`\rsarvam ${++n}`);
  }
}
console.log();

// 2. Gemini TTS (paced: the free tier has low per-minute limits)
n = 0;
for (const sit of want("tts") ? SITUATIONS : []) {
  for (const [model, voice] of GEMINI_TTS) {
    await sleep(3500);
    const r = await geminiTts(model, voice, sit.gemini ?? sit.text, sit.style);
    const system = `${model.replace("gemini-", "g-")}-${voice}`;
    const spoken = (sit.gemini ?? sit.text).replace(/<[^>]+>/g, "");
    if (r.wav) save(system, `Gemini TTS ${model} ${voice}`, sit, r.wav, { ms: r.ms, path: r.path, spoken });
    else results.push({ system, label: `Gemini TTS ${model} ${voice}`, situation: sit.id, error: r.error, attempts: r.attempts });
    process.stdout.write(`\rgemini-tts ${++n}`);
  }
}
console.log();

// 3. Gemini Live (end to end; emergency lines included only to SEE what it says: emergencies stay deterministic in AVoiceAway)
n = 0;
for (const sit of want("live") ? SITUATIONS : []) {
  await sleep(3500);
  const r = await geminiLive(sit.user);
  const system = `live-${LIVE_MODEL.replace("gemini-", "g-")}`;
  if (r.pcm?.length) save(system, `Gemini Live ${LIVE_MODEL}`, sit, wavFromPcm(r.pcm), { ms: r.totalMs, firstAudioMs: r.firstAudioMs, spoken: r.transcript || sit.text, liveTranscript: r.transcript });
  else results.push({ system, label: `Gemini Live ${LIVE_MODEL}`, situation: sit.id, error: r.error });
  process.stdout.write(`\rlive ${++n}`);
}
console.log();

writeFileSync("docs/phase-reports/voice-lab-results.json", JSON.stringify({ ranAt: new Date().toISOString(), note: "Synthetic situations. Timings are API round trips from this machine. Warmth and naturalness are NOT measured: they need human listening (blind A/B page in voice-audition/lab/index.html). Gemini Live writes its own reply, so its words differ.", availability, results }, null, 1));

// Blind A/B page: labels are shuffled per situation, names are hidden until "Reveal".
const systems = [...new Set(results.filter((r) => !r.error).map((r) => r.system))];
const label = Object.fromEntries(results.map((r) => [r.system, r.label]));
const data = { situations: SITUATIONS.map((s) => ({ id: s.id, text: s.text, emergency: !!s.emergency, samples: results.filter((r) => r.situation === s.id && !r.error).map((r) => ({ system: r.system, name: label[r.system], ms: r.ms, firstAudioMs: r.firstAudioMs ?? null, said: r.liveTranscript ?? null })) })), };
writeFileSync(`${OUT}/index.html`, `<!doctype html><html lang="en"><meta charset="utf-8"><title>AVoiceAway voice lab (blind A/B)</title>
<style>body{font:16px system-ui;margin:1rem;max-width:1100px}section{border:1px solid #bbb;border-radius:8px;padding:.8rem;margin:1rem 0}.s{display:flex;gap:.6rem;align-items:center;flex-wrap:wrap;margin:.4rem 0}audio{width:260px}.n{font-weight:700;width:2rem}.real{display:none;color:#555;font-size:.85rem}body.reveal .real{display:inline}select{font-size:1rem}small{color:#555}</style>
<h1>AVoiceAway voice lab: blind listening</h1>
<p>Same synthetic situations in every engine. <b>Listen on the device an elder would use</b> (phone speaker, normal volume). For each clip give 1 to 5 for <b>naturalness</b> and <b>warmth</b>, and tick <b>mispronounced</b> if a word or "112" sounded wrong. Names are hidden until you press Reveal. <b>Gemini Live</b> writes its own reply, so its words differ; judge its voice and manner. Emergency rows: only the voice may change, never the words.</p>
<p><button id="reveal">Reveal engine names</button> <button id="copy">Copy my ratings</button> <output id="out"></output></p>
<div id="root"></div>
<script>
const DATA=${JSON.stringify(data)},KEY="avoiceaway-lab-v1",R=JSON.parse(localStorage.getItem(KEY)||"{}"),root=document.getElementById("root");
const seeded=(s)=>{let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return()=>{h^=h<<13;h^=h>>>17;h^=h<<5;return((h>>>0)/4294967296)}};
for(const s of DATA.situations){const rnd=seeded(s.id+(localStorage.getItem("avoiceaway-lab-seed")||(localStorage.setItem("avoiceaway-lab-seed",String(Date.now())),localStorage.getItem("avoiceaway-lab-seed"))));
 const order=[...s.samples].map(x=>[rnd(),x]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
 const sec=document.createElement("section");sec.innerHTML="<h3>"+s.id+(s.emergency?" (emergency, fixed wording)":"")+"</h3><small lang='x'>"+s.text+"</small>";
 order.forEach((x,i)=>{const k=s.id+"|"+x.system,v=R[k]||{};const row=document.createElement("div");row.className="s";
  row.innerHTML="<span class='n'>"+String.fromCharCode(65+i)+"</span><audio controls preload='none' src='"+x.system+"/"+s.id+".wav'></audio>"+
  "<label>natural <select data-f='nat'><option></option>"+[1,2,3,4,5].map(n=>"<option"+(v.nat==n?" selected":"")+">"+n+"</option>").join("")+"</select></label>"+
  "<label>warm <select data-f='warm'><option></option>"+[1,2,3,4,5].map(n=>"<option"+(v.warm==n?" selected":"")+">"+n+"</option>").join("")+"</select></label>"+
  "<label><input type='checkbox' data-f='bad'"+(v.bad?" checked":"")+"> mispronounced</label><span class='real'>"+x.name+" ("+(x.firstAudioMs?x.firstAudioMs+" ms to first audio":x.ms+" ms")+")"+(x.said?" said: "+x.said:"")+"</span>";
  row.querySelectorAll("[data-f]").forEach(el=>el.onchange=()=>{const c=R[k]||(R[k]={});c[el.dataset.f]=el.type==="checkbox"?el.checked:el.value;localStorage.setItem(KEY,JSON.stringify(R))});sec.appendChild(row)});
 root.appendChild(sec)}
document.getElementById("reveal").onclick=()=>document.body.classList.toggle("reveal");
document.getElementById("copy").onclick=async()=>{const by={};for(const[k,v]of Object.entries(R)){const sys=k.split("|")[1];(by[sys]??=[]).push(v)}
 const t=Object.entries(by).map(([sys,vs])=>{const nums=f=>vs.map(v=>+v[f]).filter(Boolean);const m=a=>a.length?(a.reduce((x,y)=>x+y,0)/a.length).toFixed(1):"-";return sys+": natural "+m(nums("nat"))+", warm "+m(nums("warm"))+", mispronounced "+vs.filter(v=>v.bad).length+" of "+vs.length}).join("\\n");
 try{await navigator.clipboard.writeText(t)}catch{}document.getElementById("out").textContent=" copied";console.log(t)};
</script></html>`);

const ok = results.filter((r) => !r.error), bad = results.filter((r) => r.error);
console.log(`${ok.length} samples OK, ${bad.length} failed.`);
const bySystem = {};
for (const r of results) (bySystem[r.system] ??= { ok: 0, failed: 0, errors: new Set() })[r.error ? "failed" : "ok"]++, r.error && bySystem[r.system].errors.add(r.error);
for (const [s, v] of Object.entries(bySystem)) console.log(`  ${s}: ${v.ok} ok, ${v.failed} failed${v.failed ? " | " + [...v.errors].slice(0, 2).join(" | ") : ""}`);
console.log(`Open: ${process.cwd().replace(/\\/g, "/")}/${OUT}/index.html`);
