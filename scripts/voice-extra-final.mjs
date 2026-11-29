// A few extra short samples (English, Tenglish with v4-flash Telugu voices, Hinglish): written to voice-audition/extra.html (git-ignored).
// Each call is ledger-capped via scripts/sarvam-lib.mjs. Usage: node scripts/voice-extra-final.mjs
import { writeFileSync } from "node:fs";
import { tts, ledger } from "./sarvam-lib.mjs";
const EN = "Good morning! Did you have your BP tablet this morning? Take your time, I am listening.";
const TE_MIX = "అవునా అండి, ఉదయం BP tablet వేసుకున్నారా?";
const HI_MIX = "क्या आपने सुबह की BP tablet ले ली जी?";
const C = [
  { id: "en-f-v4-simran", lang: "en-IN", model: "bulbul:v4-flash", speaker: "simran_en_conversation", text: EN, note: "English female, v4-flash conversation" },
  { id: "en-f-v3-ritu", lang: "en-IN", model: "bulbul:v3", speaker: "ritu", text: EN, note: "English female, v3 default" },
  { id: "en-m-v3-shubh", lang: "en-IN", model: "bulbul:v3", speaker: "shubh", text: EN, note: "English male, v3" },
  { id: "te-mix-v4-kavitha", lang: "te-IN", model: "bulbul:v4-flash", speaker: "kavitha_te_conversation", text: TE_MIX, note: "Tenglish line, shortlisted female" },
  { id: "te-mix-v4-pooja", lang: "te-IN", model: "bulbul:v4-flash", speaker: "pooja_te_conversation", text: TE_MIX, note: "Tenglish line, shortlisted female" },
  { id: "hi-mix-v4-ritu", lang: "hi-IN", model: "bulbul:v4-flash", speaker: "ritu_hi_conversation", text: HI_MIX, note: "Hinglish line, shortlisted female" },
  { id: "hi-mix-v4-aayan", lang: "hi-IN", model: "bulbul:v4-flash", speaker: "aayan_hi_conversational", text: HI_MIX, note: "Hinglish line, shortlisted male" },
];
const rows = [];
for (const c of C) {
  const r = await tts({ text: c.text, model: c.model, speaker: c.speaker, lang: c.lang, tag: `extra-final:${c.id}` });
  if (r.skipped || r.status !== 200 || !r.audio?.length) { console.log(c.id, "FAILED", r.skipped ?? r.status ?? "", r.error ?? ""); rows.push({ ...c, failed: String(r.skipped ?? r.status) }); continue; }
  console.log(c.id, "ok", r.totalMs, "ms");
  rows.push({ ...c, b64: r.audio.toString("base64"), ms: r.totalMs });
}
writeFileSync("voice-audition/extra.html", `<!doctype html><meta charset="utf-8"><title>Extra voice samples</title><body style="font-family:system-ui;max-width:760px;margin:24px auto;padding:0 12px"><h1>Extra samples: English, Tenglish, Hinglish</h1>${rows.map((r) => `<section style="margin:14px 0;padding:10px;border:1px solid #ddd;border-radius:12px"><b>${r.id}</b> <small>${r.model} · ${r.speaker} · ${r.note}</small><p lang="${r.lang.slice(0, 2)}">${r.text}</p>${r.b64 ? `<audio controls preload="none" src="data:audio/wav;base64,${r.b64}"></audio>` : `<em>not generated (${r.failed})</em>`}</section>`).join("")}</body>`);
console.log("estimated spend so far (INR):", ledger.estimatedSpentInr, "of", ledger.budgetInr);
