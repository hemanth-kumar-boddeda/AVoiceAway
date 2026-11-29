// Short Telugu and Hindi conversational samples from candidate Sarvam voices (bulbul:v3 speakers and bulbul:v4-flash personas),
// female and male, written as one page with players so they can be compared by ear. Each call is logged with an estimated cost in
// docs/phase-reports/sarvam-ledger.json (git-ignored) and the helper refuses to pass the development budget.
// Usage: node scripts/voice-compare-final.mjs            -> voice-audition/compare.html (git-ignored)
import { mkdirSync, writeFileSync } from "node:fs";
import { tts, ledger } from "./sarvam-lib.mjs";

const OUT = "voice-audition";
mkdirSync(OUT, { recursive: true });

// What the app really says now (revised onboarding wording), plus one Tenglish line. Synthetic name only.
const TE = "నమస్కారం అండి! మిమ్మల్ని ఏమని పిలవమంటారు? మీ పేరు చెప్పండి.";
const TE_MIX = "అవునా అండి, ఉదయం BP tablet వేసుకున్నారా?";
const HI = "नमस्ते जी! मैं आपको किस नाम से बुलाऊँ? अपना नाम बताइए।";

const CANDIDATES = [
  { id: "te-f-v3-ritu", lang: "te-IN", model: "bulbul:v3", speaker: "ritu", text: TE, note: "female, current default" },
  { id: "te-f-v3-kavya", lang: "te-IN", model: "bulbul:v3", speaker: "kavya", text: TE, note: "female" },
  { id: "te-f-v3-priya", lang: "te-IN", model: "bulbul:v3", speaker: "priya", text: TE, note: "female" },
  { id: "te-f-v3-pooja", lang: "te-IN", model: "bulbul:v3", speaker: "pooja", text: TE, note: "female" },
  { id: "te-f-v3-kavitha", lang: "te-IN", model: "bulbul:v3", speaker: "kavitha", text: TE, note: "female" },
  { id: "te-f-v4-kavitha", lang: "te-IN", model: "bulbul:v4-flash", speaker: "kavitha_te_conversation", text: TE, note: "female, v4-flash Telugu conversation persona" },
  { id: "te-f-v4-pooja", lang: "te-IN", model: "bulbul:v4-flash", speaker: "pooja_te_conversation", text: TE, note: "v4-flash Telugu conversation persona" },
  { id: "te-m-v3-shubh", lang: "te-IN", model: "bulbul:v3", speaker: "shubh", text: TE, note: "male (documented)" },
  { id: "te-m-v3-aditya", lang: "te-IN", model: "bulbul:v3", speaker: "aditya", text: TE, note: "male" },
  { id: "te-m-v3-rahul", lang: "te-IN", model: "bulbul:v3", speaker: "rahul", text: TE, note: "male" },
  { id: "te-m-v3-amit", lang: "te-IN", model: "bulbul:v3", speaker: "amit", text: TE, note: "male" },
  { id: "te-m-v3-kabir", lang: "te-IN", model: "bulbul:v3", speaker: "kabir", text: TE, note: "male" },
  { id: "te-mix-v3-ritu", lang: "te-IN", model: "bulbul:v3", speaker: "ritu", text: TE_MIX, note: "Tenglish line, female default" },
  { id: "te-mix-v3-shubh", lang: "te-IN", model: "bulbul:v3", speaker: "shubh", text: TE_MIX, note: "Tenglish line, male" },
  { id: "hi-f-v3-ritu", lang: "hi-IN", model: "bulbul:v3", speaker: "ritu", text: HI, note: "female, current default" },
  { id: "hi-f-v4-ritu", lang: "hi-IN", model: "bulbul:v4-flash", speaker: "ritu_hi_conversation", text: HI, note: "female, v4-flash conversation persona" },
  { id: "hi-m-v3-shubh", lang: "hi-IN", model: "bulbul:v3", speaker: "shubh", text: HI, note: "male" },
  { id: "hi-m-v4-aayan", lang: "hi-IN", model: "bulbul:v4-flash", speaker: "aayan_hi_conversational", text: HI, note: "male, v4-flash conversational persona" },
];

const rows = [];
for (const c of CANDIDATES) {
  const r = await tts({ text: c.text, model: c.model, speaker: c.speaker, lang: c.lang, tag: `compare-final:${c.id}` });
  if (r.skipped || r.status !== 200 || !r.audio?.length) {
    console.log(c.id, "FAILED", r.skipped ?? r.status ?? "", r.error ?? "");
    rows.push({ ...c, failed: String(r.skipped ?? r.status) });
    continue;
  }
  writeFileSync(`${OUT}/${c.id}.wav`, r.audio);
  console.log(c.id, "ok", r.totalMs, "ms");
  rows.push({ ...c, b64: r.audio.toString("base64"), ms: r.totalMs });
}
const html = `<!doctype html><meta charset="utf-8"><title>Voice comparison</title><body style="font-family:system-ui;max-width:760px;margin:24px auto;padding:0 12px"><h1>AVoiceAway voice comparison</h1><p>Synthetic lines only. Listen, then tell me the ids you prefer for Telugu female, Telugu male, Hindi female and Hindi male.</p>${rows
  .map((r) => `<section style="margin:14px 0;padding:10px;border:1px solid #ddd;border-radius:12px"><b>${r.id}</b> <small>${r.model} · ${r.speaker} · ${r.note}</small><p lang="${r.lang.slice(0, 2)}" style="margin:6px 0">${r.text}</p>${r.b64 ? `<audio controls preload="none" src="data:audio/wav;base64,${r.b64}"></audio><small> ${r.ms} ms</small>` : `<em>not generated (${r.failed})</em>`}</section>`)
  .join("")}</body>`;
writeFileSync(`${OUT}/compare.html`, html);
console.log("estimated spend so far (INR):", ledger.estimatedSpentInr, "of", ledger.budgetInr);
