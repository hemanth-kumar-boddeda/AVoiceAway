// Shared by the browser (encode the recording) and the server (validate what arrives).
const TARGET_RATE = 16_000;

/** Resamples mono float samples to 16 kHz (averaging when downsampling) and writes a 16-bit PCM WAV. */
export function encodeWav16kMono(samples: Float32Array, sampleRate: number): Uint8Array {
  const ratio = sampleRate / TARGET_RATE;
  const outLength = Math.max(0, Math.floor(samples.length / ratio));
  const pcm = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j];
    const v = Math.max(-1, Math.min(1, sum / (end - start)));
    pcm[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
  }

  const out = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(out.buffer);
  const ascii = (offset: number, text: string) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + pcm.byteLength, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, TARGET_RATE, true);
  view.setUint32(28, TARGET_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, pcm.byteLength, true);
  for (let i = 0; i < pcm.length; i++) view.setInt16(44 + i * 2, pcm[i], true);
  return out;
}

export type WavInfo = { sampleRate: number; channels: number; bitsPerSample: number; durationSeconds: number };

/** Reads the fmt and data chunks. Throws on anything that is not a well-formed PCM WAV. */
export function parseWavInfo(bytes: Uint8Array): WavInfo {
  const bad = () => new Error("Not a valid WAV file.");
  if (bytes.length < 44) throw bad();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(...bytes.subarray(o, o + 4));
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw bad();

  let fmt: { channels: number; sampleRate: number; bitsPerSample: number } | null = null;
  let dataBytes: number | null = null;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt " && offset + 24 <= bytes.length) {
      if (view.getUint16(offset + 8, true) !== 1) throw bad();
      fmt = { channels: view.getUint16(offset + 10, true), sampleRate: view.getUint32(offset + 12, true), bitsPerSample: view.getUint16(offset + 22, true) };
    } else if (id === "data") {
      dataBytes = Math.min(size, bytes.length - offset - 8);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (!fmt || dataBytes === null || fmt.channels < 1 || fmt.sampleRate < 1 || fmt.bitsPerSample < 8) throw bad();
  const bytesPerSecond = fmt.sampleRate * fmt.channels * (fmt.bitsPerSample / 8);
  return { ...fmt, durationSeconds: dataBytes / bytesPerSecond };
}
