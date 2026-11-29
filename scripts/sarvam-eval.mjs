// Live comparison, ~360 characters per model in total. Bulbul v3 vs v4 Flash (stream first-byte and total, non-stream) and Saaras v4
// on the generated audio. The STT part is a ROUND TRIP ON SYNTHETIC SPEECH: it shows the endpoint works and its latency, not accuracy on real elders.
import { ledger, stt, tts } from "./sarvam-lib.mjs";

const LINES = {
  "te-IN": "అవునండి, ఉదయం టాబ్లెట్ వేసుకున్నానని మీరు చెప్పారు. సరే, గుర్తు పెట్టుకున్నాను.",
  "hi-IN": "जी, आपने सुबह की दवा ली, यह मैंने लिख लिया है। आज शाम को बेटा आ रहा है।",
  "en-IN": "Yes, you told me you took your morning tablet. Okay, I will remember that.",
};
const MODELS = [
  { model: "bulbul:v3", speaker: { "te-IN": "ritu", "hi-IN": "ritu", "en-IN": "ritu" } },
  { model: "bulbul:v4-flash", speaker: { "te-IN": "kavitha_te_conversation", "hi-IN": "roopa_hi_companion", "en-IN": "aparna_en_companion" } },
];
const rows = [];
for (const m of MODELS) {
  for (const [lang, text] of Object.entries(LINES)) {
    const speaker = m.speaker[lang];
    const s = await tts({ text, model: m.model, speaker, lang, stream: true, tag: "eval-stream" });
    const w = await tts({ text, model: m.model, speaker, lang, stream: false, tag: "eval-wav" });
    let heard = null;
    if (w.audio?.length > 44) {
      const byteRate = w.audio.readUInt32LE(28);
      const seconds = Math.round(((w.audio.length - 44) / byteRate) * 10) / 10;
      heard = await stt({ wav: w.audio, seconds, tag: `eval-stt-${m.model}-${lang}` });
      heard.seconds = seconds;
    }
    rows.push({ model: m.model, lang, speaker, streamStatus: s.status ?? s.skipped, streamFirstByteMs: s.firstByteMs, streamTotalMs: s.totalMs, wavStatus: w.status ?? w.skipped, wavTotalMs: w.totalMs, audioSeconds: heard?.seconds, sttStatus: heard?.status, sttMs: heard?.totalMs, sttLang: heard?.language, sttText: heard?.transcript, sttError: heard?.error, ttsError: s.error ?? w.error });
  }
}
console.log(JSON.stringify(rows, null, 1));
console.log("estimated spent so far (INR):", ledger.estimatedSpentInr);
