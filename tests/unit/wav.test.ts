import { describe, expect, it } from "vitest";
import { encodeWav16kMono, parseWavInfo } from "@/lib/wav";

function sine(seconds: number, sampleRate: number, amplitude = 0.5) {
  const out = new Float32Array(Math.round(seconds * sampleRate));
  for (let i = 0; i < out.length; i++) out[i] = amplitude * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
  return out;
}

describe("encodeWav16kMono", () => {
  it("resamples 48 kHz input to a 16 kHz mono 16-bit WAV of the same duration", () => {
    const wav = encodeWav16kMono(sine(1, 48_000), 48_000);
    expect(parseWavInfo(wav)).toMatchObject({ sampleRate: 16_000, channels: 1, bitsPerSample: 16 });
    expect(parseWavInfo(wav).durationSeconds).toBeCloseTo(1, 2);
  });

  it("keeps 16 kHz input at 16 kHz", () => {
    const wav = encodeWav16kMono(sine(0.5, 16_000), 16_000);
    expect(parseWavInfo(wav).durationSeconds).toBeCloseTo(0.5, 2);
  });

  it("clamps out-of-range samples instead of wrapping", () => {
    const wav = encodeWav16kMono(new Float32Array([2, -2, 0.5]), 16_000);
    const view = new DataView(wav.buffer, wav.byteOffset + 44);
    expect(view.getInt16(0, true)).toBe(32767);
    expect(view.getInt16(2, true)).toBe(-32768);
  });
});

describe("parseWavInfo", () => {
  it("rejects data that is not a RIFF/WAVE file", () => {
    expect(() => parseWavInfo(new Uint8Array(100))).toThrow(/wav/i);
    expect(() => parseWavInfo(new TextEncoder().encode("not audio at all, definitely not riff"))).toThrow(/wav/i);
  });

  it("rejects a truncated header", () => {
    expect(() => parseWavInfo(encodeWav16kMono(sine(0.1, 16_000), 16_000).slice(0, 20))).toThrow(/wav/i);
  });
});
