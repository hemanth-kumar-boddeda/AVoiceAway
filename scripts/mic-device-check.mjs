// Real-hardware check, NOT a speech test: can the browser open this computer's physical microphone, and does it deliver audio?
// It records 2 seconds of whatever the room sounds like and reports the device name and the signal level. It cannot prove that
// AVoiceAway understands a person, because no person speaks in this check. Nothing is uploaded or stored.
//   node scripts/mic-device-check.mjs
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "msedge", args: [] }); // no fake-device flags: the real microphone
const ctx = await browser.newContext({ permissions: ["microphone"] });
const page = await ctx.newPage();
await page.goto("http://localhost:3000/"); // localhost counts as a secure page, which getUserMedia needs; nothing is sent
const result = await page.evaluate(async () => {
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput").map((d) => d.label || "(unnamed input)");
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    return { ok: false, devices, error: String(e) };
  }
  const track = stream.getAudioTracks()[0];
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  src.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);
  let peak = 0, sum = 0, n = 0;
  const end = performance.now() + 2000;
  while (performance.now() < end) {
    analyser.getFloatTimeDomainData(buf);
    for (const v of buf) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++; }
    await new Promise((r) => setTimeout(r, 50));
  }
  stream.getTracks().forEach((t) => t.stop());
  return { ok: true, devices, usedDevice: track.label, sampleRate: ctx.sampleRate, rms: Math.sqrt(sum / n), peak, framesRead: n };
});
await browser.close();
console.log(JSON.stringify(result, null, 2));
