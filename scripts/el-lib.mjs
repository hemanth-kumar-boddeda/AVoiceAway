// Shared ElevenLabs helper for the evaluation scripts. Key from the git-ignored .env, never printed.
// Every request's credit cost is read from the `character-cost` response header and added to a ledger file,
// and the helper refuses to go past the budget.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

try { process.loadEnvFile(".env"); } catch { /* checked below */ }
export const key = process.env.ELEVENLABS_API_KEY?.trim();
if (!key) { console.error("ELEVENLABS_API_KEY missing in .env"); process.exit(1); }
export const BUDGET = Number(process.env.EL_BUDGET) || 2000;
const LEDGER = "docs/phase-reports/elevenlabs-ledger.json";
export const ledger = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, "utf8")) : { spent: 7, note: "7 = first connectivity test", requests: [] };
export const save = () => writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));
export const scrub = (s) => String(s).split(key).join("<key>").slice(0, 300);
mkdirSync("docs/phase-reports", { recursive: true });

// Premade voices exist on every account and need no voices_read permission.
export const VOICES = { Sarah: "EXAVITQu4vr4xnSDxMaL", Alice: "Xb7hH8MSUJpSbSDYk0k2", Matilda: "XrExE9yKIg1WjnnlVkGX" };

// POST text-to-speech (stream=false) or /stream (stream=true). Returns timings, cost and audio bytes.
export async function tts({ voice, model, text, stream = false, settings, format = "mp3_44100_64", tag = "" }) {
  const projected = [...text].length * 1.0;
  if (ledger.spent + projected > BUDGET) return { skipped: `budget: ${ledger.spent} spent + ~${projected} > ${BUDGET}` };
  const t0 = performance.now();
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICES[voice] ?? voice}${stream ? "/stream" : ""}?output_format=${format}`, {
    method: "POST", headers: { "xi-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: model, ...(settings ? { voice_settings: settings } : {}) }),
  });
  const headersMs = Math.round(performance.now() - t0);
  if (!res.ok) return { status: res.status, headersMs, error: scrub(await res.text()) };
  const chunks = []; let firstByteMs = null;
  const reader = res.body.getReader();
  for (;;) { const { done, value } = await reader.read(); if (done) break; firstByteMs ??= Math.round(performance.now() - t0); chunks.push(Buffer.from(value)); }
  const totalMs = Math.round(performance.now() - t0);
  const cost = Number(res.headers.get("character-cost") ?? NaN);
  ledger.spent += Number.isFinite(cost) ? cost : projected;
  ledger.requests.push({ tag, model, voice, stream, chars: [...text].length, cost: Number.isFinite(cost) ? cost : null, firstByteMs, totalMs });
  save();
  return { status: 200, headersMs, firstByteMs, totalMs, cost, audio: Buffer.concat(chunks) };
}
