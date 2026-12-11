// Voice audition on REAL companion replies (taken from the live Gemini audit). Streams mp3 per voice, saves it for a human to hear,
// records time to first audio byte and total time, and does ONE speech-to-text round trip per voice as a rough pronunciation check.
// Hard session cap below (estimated, pre-GST, at the helper's deliberately high rates). Never prints the key.
import { mkdirSync, writeFileSync } from "node:fs";
import { ledger, key, save, tts, RATE } from "./sarvam-lib.mjs";

const SESSION_CAP_INR = Number(process.env.CAP ?? 3.4); // about 4.0 with 18% GST
const start = ledger.estimatedSpentInr;
const OUT = "voice-audition/sarvam";
mkdirSync(OUT, { recursive: true });
const LINES = {
  te: ["te-IN", "అవునండి, పిల్లలు అలా ఆడుతుంటే చూస్తూ ఉంటే మనసుకి చాలా హాయిగా ఉంటుంది కదా."],
  tenglish: ["te-IN", "అయ్యో, doctor appointment కి cab book చేయడం కష్టం కదా. నేను కొంచెం help చేయనా?"],
  hi: ["hi-IN", "अरे वाह जी! सुबह मंदिर जाना और पूजा करना बहुत सुकून की बात है।"],
  en: ["en-IN", "Oh, that is so sweet! Making her favourite dosa will be such a special treat for her visit."],
};
const V = (id, model, speaker, line) => ({ id, model, speaker, line });
const VOICES = [
  V("v3-ritu", "bulbul:v3", "ritu", "te"), V("v3-kavitha", "bulbul:v3", "kavitha", "te"),
  V("v4-kavitha_te_conversation", "bulbul:v4-flash", "kavitha_te_conversation", "te"), V("v4-pooja_te_conversation", "bulbul:v4-flash", "pooja_te_conversation", "te"),
  V("v3-ritu", "bulbul:v3", "ritu", "tenglish"), V("v4-kavitha_te_conversation", "bulbul:v4-flash", "kavitha_te_conversation", "tenglish"),
  V("v3-ritu", "bulbul:v3", "ritu", "hi"), V("v4-roopa_hi_companion", "bulbul:v4-flash", "roopa_hi_companion", "hi"),
  V("v4-shalini_hi_companion", "bulbul:v4-flash", "shalini_hi_companion", "hi"), V("v4-ritu_hi_conversation", "bulbul:v4-flash", "ritu_hi_conversation", "hi"),
  V("v3-ritu", "bulbul:v3", "ritu", "en"), V("v4-aparna_en_companion", "bulbul:v4-flash", "aparna_en_companion", "en"), V("v4-shalini_en_companion", "bulbul:v4-flash", "shalini_en_companion", "en"),
];
const rows = [];
for (const v of VOICES.filter((x) => !process.env.ONLY || process.env.ONLY.split(",").includes(x.line + ":" + x.id))) {
  if (ledger.estimatedSpentInr - start > SESSION_CAP_INR) { console.log("session cap reached, stopping"); break; }
  const [lang, text] = LINES[v.line];
  const r = await tts({ text, model: v.model, speaker: v.speaker, lang, stream: true, tag: `audition-${v.line}-${v.id}` });
  const row = { line: v.line, voice: v.id, model: v.model, status: r.status ?? r.skipped, firstByteMs: r.firstByteMs, totalMs: r.totalMs, bytes: r.audio?.length, error: r.error };
  if (r.audio?.length > 1000) {
    const file = `${v.line}-${v.id}.mp3`;
    writeFileSync(`${OUT}/${file}`, r.audio);
    row.file = file;
    // rough clip length: mp3 at 22.05 kHz is variable; estimate from bytes at ~32 kbps only for the cost of the STT call
    const secs = Math.max(2, r.audio.length / 4000);
    const est = (secs / 60) * RATE.sttPerMinute;
    const form = new FormData();
    form.append("file", new Blob([r.audio], { type: "audio/mpeg" }), "speech.mp3");
    form.append("model", "saaras:v4"); form.append("language_code", "unknown"); form.append("mode", "transcribe");
    const t0 = performance.now();
    const res = await fetch("https://api.sarvam.ai/speech-to-text", { method: "POST", headers: { "api-subscription-key": key }, body: form });
    const body = await res.text();
    ledger.estimatedSpentInr = Math.round((ledger.estimatedSpentInr + est) * 1000) / 1000;
    ledger.requests.push({ tag: `audition-stt-${v.line}-${v.id}`, kind: "stt", status: res.status, estCostInr: est }); save();
    try { row.heard = JSON.parse(body).transcript; } catch { row.heard = `HTTP ${res.status}`; }
    row.sttMs = Math.round(performance.now() - t0);
  }
  rows.push(row);
  console.log(JSON.stringify(row));
}
writeFileSync(`${OUT}/results${process.env.ONLY ? "-2" : ""}.json`, JSON.stringify({ lines: LINES, rows }, null, 1));
if (!process.env.ONLY) writeFileSync(`${OUT}/index.html`, `<meta charset=utf-8><title>Sarvam audition</title><body style="font:16px system-ui;max-width:800px;margin:2em auto"><h1>Sarvam voice audition</h1>` +
  Object.entries(LINES).map(([k, [l, t]]) => `<h2>${k} (${l})</h2><p lang=${l.slice(0, 2)}>${t}</p>` + rows.filter((r) => r.line === k && r.file).map((r) => `<p><b>${r.voice}</b> first byte ${r.firstByteMs} ms, total ${r.totalMs} ms<br><audio controls src="${r.file}"></audio><br><small>STT heard: ${r.heard ?? ""}</small></p>`).join("")).join(""));
console.log("session spend (INR, est, pre-GST):", Math.round((ledger.estimatedSpentInr - start) * 100) / 100, "ledger total:", ledger.estimatedSpentInr);
