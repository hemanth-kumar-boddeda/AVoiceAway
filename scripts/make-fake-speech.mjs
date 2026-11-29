// Makes tests/fixtures/fake-speech.wav: a looping fake microphone for browser tests. Each 7-second cycle is a short stretch of
// voice-like sound (a 150 Hz tone with harmonics, shaped like syllables) followed by silence. It is NOT speech, so it only tests the
// audio plumbing (voice detection, uploads, orb, turn-taking); real speech is tested with a real microphone, by hand.
import { writeFileSync, mkdirSync } from "node:fs";
const RATE = 16000;
const secs = 7;
const out = new Int16Array(RATE * secs);
for (let i = 0; i < out.length; i++) {
  const t = i / RATE;
  let v = 0;
  if (t > 0.5 && t < 2.5) {
    const syll = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * (t - 0.5)); // about four syllables a second
    v = syll * 0.32 * (Math.sin(2 * Math.PI * 150 * t) + 0.5 * Math.sin(2 * Math.PI * 300 * t) + 0.3 * Math.sin(2 * Math.PI * 900 * t));
  }
  out[i] = Math.max(-1, Math.min(1, v)) * 32767;
}
const buf = Buffer.alloc(44 + out.length * 2);
buf.write("RIFF", 0); buf.writeUInt32LE(36 + out.length * 2, 4); buf.write("WAVEfmt ", 8);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(RATE, 24);
buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(out.length * 2, 40);
Buffer.from(out.buffer).copy(buf, 44);
mkdirSync("tests/fixtures", { recursive: true });
writeFileSync("tests/fixtures/fake-speech.wav", buf);
console.log("wrote tests/fixtures/fake-speech.wav", buf.length, "bytes");
