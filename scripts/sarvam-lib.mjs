// Live Sarvam helper for evaluation scripts. Key comes from the git-ignored .env and is never printed.
// Sarvam returns no cost header, so every call is logged with an ESTIMATED cost (rates below, from Sarvam's public price page as
// remembered by the author: check them and the real balance on the Sarvam dashboard). The helper refuses to pass the dev budget.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

try { process.loadEnvFile(".env"); } catch { /* checked below */ }
export const key = process.env.SARVAM_API_KEY?.trim();
if (!key) { console.error("SARVAM_API_KEY missing in .env"); process.exit(1); }

export const DEV_BUDGET_INR = 20; // cumulative estimate cap (pre-GST): 7.24 already logged + ~12.76 new = ~15 credits with 18% GST; remainder reserved for rehearsals and finale
export const RATE = { ttsPer1000Chars: 3.0, sttPerMinute: 0.5 }; // INR, deliberately on the high side
const LEDGER = "docs/phase-reports/sarvam-ledger.json";
mkdirSync("docs/phase-reports", { recursive: true });
export const ledger = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, "utf8")) : { budgetInr: DEV_BUDGET_INR, estimatedSpentInr: 0, note: "costs are estimates, not billed amounts", requests: [] };
export const save = () => writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));
const scrub = (s) => String(s).split(key).join("<key>").slice(0, 300);
const charge = (inr) => (ledger.estimatedSpentInr = Math.round((ledger.estimatedSpentInr + inr) * 1000) / 1000);
const over = (inr) => ledger.estimatedSpentInr + inr > DEV_BUDGET_INR;

export async function tts({ text, model = "bulbul:v3", speaker = "ritu", lang = "en-IN", stream = false, tag = "" }) {
  const est = ([...text].length / 1000) * RATE.ttsPer1000Chars;
  if (over(est)) return { skipped: `budget: ${ledger.estimatedSpentInr} + ~${est} > ${DEV_BUDGET_INR}` };
  const t0 = performance.now();
  const body = { text, language_code: lang, model, speaker, enable_preprocessing: true, ...(stream ? { output_audio_codec: "mp3", speech_sample_rate: 22050 } : { output_audio_codec: "wav" }) };
  const res = await fetch(`https://api.sarvam.ai/text-to-speech${stream ? "/stream" : ""}`, { method: "POST", headers: { "api-subscription-key": key, "content-type": "application/json" }, body: JSON.stringify(body) });
  const headersMs = Math.round(performance.now() - t0);
  if (!res.ok) { const e = scrub(await res.text()); ledger.requests.push({ tag, kind: "tts", model, speaker, status: res.status, headersMs, error: e }); save(); return { status: res.status, headersMs, error: e }; }
  let audio, firstByteMs = null;
  if (stream) {
    const chunks = [];
    const reader = res.body.getReader();
    for (;;) { const { done, value } = await reader.read(); if (done) break; firstByteMs ??= Math.round(performance.now() - t0); chunks.push(Buffer.from(value)); }
    audio = Buffer.concat(chunks);
  } else {
    const j = await res.json();
    audio = Buffer.from(j.audios?.[0] ?? "", "base64");
    firstByteMs = Math.round(performance.now() - t0);
  }
  const totalMs = Math.round(performance.now() - t0);
  charge(est);
  ledger.requests.push({ tag, kind: "tts", model, speaker, lang, stream, chars: [...text].length, status: 200, headersMs, firstByteMs, totalMs, estCostInr: est, audioBytes: audio.length });
  save();
  return { status: 200, headersMs, firstByteMs, totalMs, audio };
}

// wav: Buffer of a WAV file. seconds: its length, used only for the cost estimate.
export async function stt({ wav, seconds, model = "saaras:v4", lang = "unknown", tag = "" }) {
  const est = (seconds / 60) * RATE.sttPerMinute;
  if (over(est)) return { skipped: `budget: ${ledger.estimatedSpentInr} + ~${est} > ${DEV_BUDGET_INR}` };
  const form = new FormData();
  form.append("file", new Blob([wav], { type: "audio/wav" }), "speech.wav");
  form.append("model", model);
  form.append("language_code", lang);
  form.append("mode", "transcribe");
  const t0 = performance.now();
  const res = await fetch("https://api.sarvam.ai/speech-to-text", { method: "POST", headers: { "api-subscription-key": key }, body: form });
  const totalMs = Math.round(performance.now() - t0);
  const text = await res.text();
  if (!res.ok) { ledger.requests.push({ tag, kind: "stt", model, status: res.status, totalMs, error: scrub(text) }); save(); return { status: res.status, totalMs, error: scrub(text) }; }
  const j = JSON.parse(text);
  charge(est);
  ledger.requests.push({ tag, kind: "stt", model, status: 200, seconds, totalMs, estCostInr: est, languageDetected: j.language_code ?? null });
  save();
  return { status: 200, totalMs, transcript: j.transcript, language: j.language_code };
}
