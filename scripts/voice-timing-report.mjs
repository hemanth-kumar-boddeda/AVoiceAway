// Median and 90th percentile of the browser timings, per engine (or per configuration for older files), with sample sizes.
// Usage: node scripts/voice-timing-report.mjs file.jsonl|file.json [...]   (VOICE_TIMING_LOG files, or JSON copied from localStorage['avoiceaway.voiceTimings'])
// Natural engine: node scripts/voice-timing-report.mjs --natural voice-poc/logs/events.jsonl
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const natural = args[0] === "--natural";
const files = natural ? args.slice(1) : args;
const text = (f) => readFileSync(f, "utf8").replace(/^﻿/, "").trim();
const read = (f) => (text(f).startsWith("[") ? JSON.parse(text(f)) : text(f).split("\n").filter(Boolean).map((l) => JSON.parse(l)));
const at = (sorted, q) => sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)]; // nearest rank
const line = (name, vals) => {
  const v = vals.filter(Number.isFinite).sort((a, b) => a - b);
  if (v.length) console.log(`  ${name.padEnd(14)} n=${String(v.length).padEnd(3)} median=${String(at(v, 0.5)).padStart(6)}  p90=${String(at(v, 0.9)).padStart(6)}  max=${String(v.at(-1)).padStart(6)}`);
};

if (natural) {
  const rows = files.flatMap(read);
  const by = (e, k) => rows.filter((r) => r.event === e).map((r) => r[k]);
  console.log("natural engine (voice-poc), ms");
  line("heardResponse", by("heard_response_ms", "ms")); // phone browser: end of speech to first loud sound
  line("firstAudio", by("first_audio", "ms_after_speech_end"));
  line("sttFinal", by("stt_final", "ms_after_speech_end"));
  line("careRequest", by("care_request", "ms")); // the app turn, as the engine sees it
  line("appLlm", by("care_request", "app_llm_ms"));
  process.exit(0);
}

const all = files.flatMap(read);
if (!all.length) (console.error("No rows."), process.exit(1));
const turns = all.filter((r) => r.kind === "turn").sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
// A tts row (server: time until the voice service started answering) belongs to the next turn row of the same engine.
const tts = all.filter((r) => r.kind === "tts");
for (const r of turns) {
  const m = tts.filter((x) => x.engine === r.engine && x.t <= r.t).at(-1);
  if (m && !m.used) ((m.used = true), (r.ttsReadyMs = m.ttsReadyMs));
  if (Number.isFinite(r.responseMs) && Number.isFinite(r.playingMs)) r.ttsToSoundMs = r.playingMs - r.responseMs; // TTS request to the first byte playing
  if (Number.isFinite(r.audibleMs) && Number.isFinite(r.playingMs)) r.leadSilenceMs = r.audibleMs - r.playingMs; // clip's own leading silence + output delay
  if (Number.isFinite(r.sttMs) && Number.isFinite(r.llmMs) && Number.isFinite(r.serverMs)) r.serverOtherMs = r.serverMs - r.sttMs - r.llmMs;
}
const groupOf = (r) => r.engine ?? `${r.fast ? "fast" : "off"} silence=${r.endSilenceMs} barge=${r.bargeHoldMs}`;
const FIELDS = ["endpointMs", "netMs", "sttMs", "prepMs", "llmMs", "llmMaxMs", "llmCalls", "llm1Ms", "llm2Ms", "llm3Ms", "checkMs", "dbMs", "serverOtherMs", "serverMs", "responseMs", "ttsReadyMs", "ttsToSoundMs", "playingMs", "leadSilenceMs", "audibleMs"];
for (const g of [...new Set(turns.map(groupOf))].sort()) {
  const mine = turns.filter((r) => groupOf(r) === g);
  console.log(`\n${g}  (${mine.length} turns; audibleMs = end of speech to first audible sound)`);
  console.log(`  failed turns=${mine.filter((r) => r.failed).length}  timeouts=${mine.filter((r) => r.timeout).length}`);
  for (const f of FIELDS) line(f, mine.map((r) => r[f]));
}
