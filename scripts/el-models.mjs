// Which ElevenLabs models answer for this key, and how fast? One short Telugu line per model, streaming endpoint. ~90 credits.
import { mkdirSync, writeFileSync } from "node:fs";
import { ledger, tts } from "./el-lib.mjs";
mkdirSync("voice-audition/el", { recursive: true });
const text = "అవునా? ఈ రోజు ఏం చేశారు?";
const out = [];
for (const model of ["eleven_v3", "eleven_v4_turbo", "eleven_v4", "eleven_v3_conversational"]) {
  const r = await tts({ voice: "Sarah", model, text, stream: true, tag: "model-probe" });
  const { audio, ...rest } = r;
  out.push({ model, ...rest, bytes: audio?.length });
  if (audio) writeFileSync(`voice-audition/el/probe-${model}.mp3`, audio);
  console.log(JSON.stringify({ model, ...rest, bytes: audio?.length, error: rest.error?.slice(0, 160) }));
}
console.log("spent so far:", ledger.spent);
writeFileSync("docs/phase-reports/elevenlabs-models.json", JSON.stringify(out, null, 2));
