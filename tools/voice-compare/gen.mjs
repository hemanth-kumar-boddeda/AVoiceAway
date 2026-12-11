// Generates the audition clips. REAL Sarvam calls: spends credits. Hard-capped by CAP_CHARS (default 3000) and skips clips that already exist.
// Run: NODE_USE_SYSTEM_CA=1 node gen.mjs   (key is read from ../../../AVoiceAway/.env, never printed)
import fs from "node:fs";
import path from "node:path";
const dir = path.dirname(new URL(import.meta.url).pathname);
const key = fs.readFileSync(process.env.KEYS_ENV ?? path.join(process.env.HOME, "Downloads/AVoiceAway/.env"), "utf8").match(/^SARVAM_API_KEY=(.*)$/m)?.[1]?.trim();
if (!key) throw new Error("no SARVAM_API_KEY");
const CAP = Number(process.env.CAP_CHARS ?? 3000);
const passages = JSON.parse(fs.readFileSync(path.join(dir, "passages.json"), "utf8"));
const voices = JSON.parse(fs.readFileSync(path.join(dir, "voices.json"), "utf8"));
const ledgerPath = path.join(dir, "out", "ledger.json");
const ledger = fs.existsSync(ledgerPath) ? JSON.parse(fs.readFileSync(ledgerPath, "utf8")) : { chars: 0, inr_estimate: 0, clips: {} };
const price = (m) => (m === "bulbul:v4-flash" ? 2 : 3); // INR per 1,000 chars, sarvam.ai/api-pricing 2026-12-11
for (const v of voices) for (const p of passages) {
  const id = `${v.id}__${p.id}`, file = path.join(dir, "out", `${id}.mp3`);
  if (fs.existsSync(file)) continue;
  const n = [...p.text].length;
  if (ledger.chars + n > CAP) { console.log("CAP reached, stopping before", id); fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 1)); process.exit(0); }
  const body = { text: p.text, language_code: "te-IN", model: v.model, speaker: v.speaker, output_audio_codec: "mp3", speech_sample_rate: 22050, enable_preprocessing: true, ...(v.pace ? { pace: v.pace } : {}), ...(v.temperature ? { temperature: v.temperature } : {}) };
  const t0 = performance.now();
  const res = await fetch("https://api.sarvam.ai/text-to-speech/stream", { method: "POST", headers: { "api-subscription-key": key, "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) { console.log(id, "HTTP", res.status, (await res.text()).slice(0, 200)); process.exit(1); }
  const reader = res.body.getReader(); const parts = []; let first = null;
  for (;;) { const { done, value } = await reader.read(); if (done) break; if (first === null) first = performance.now() - t0; parts.push(value); }
  fs.writeFileSync(file, Buffer.concat(parts));
  ledger.chars += n; ledger.inr_estimate = Math.round((ledger.inr_estimate + (n * price(v.model)) / 1000) * 1000) / 1000;
  ledger.clips[id] = { chars: n, firstByteMs: Math.round(first), totalMs: Math.round(performance.now() - t0), bytes: Buffer.concat(parts).length };
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 1));
  console.log(id, ledger.clips[id].firstByteMs + "ms first byte", `chars=${ledger.chars} ~INR ${ledger.inr_estimate}`);
}
console.log("done", ledger.chars, "chars, ~INR", ledger.inr_estimate);
