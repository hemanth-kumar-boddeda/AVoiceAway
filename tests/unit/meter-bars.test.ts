import { describe, expect, it } from "vitest";
import { emptyLevels, Meter } from "@/lib/mic-session";
import { DEFAULT_VAD } from "@/lib/vad";

// Finale hardening (Batch B, hands-free E2E flake): the spectrum is in decibels, so faint noise the voice detector ignores used to
// draw bars at 0.6-0.7 of full height (measured in the E2E run with Chromium's fake microphone). Bars must follow real loudness.
function fakeCtx(amplitude: number, spectrumByte: number) {
  const analyser = {
    fftSize: 0,
    smoothingTimeConstant: 0,
    get frequencyBinCount() { return this.fftSize / 2; },
    getByteTimeDomainData(a: Uint8Array) { for (let i = 0; i < a.length; i++) a[i] = 128 + Math.round(amplitude * 128 * (i % 2 ? 1 : -1)); },
    getByteFrequencyData(a: Uint8Array) { a.fill(spectrumByte); },
  };
  return { createAnalyser: () => analyser } as unknown as AudioContext;
}
const maxBar = (amplitude: number, spectrumByte = 180) => Math.max(...new Meter(fakeCtx(amplitude, spectrumByte)).read(emptyLevels(), 48_000).bars);

describe("wave bars follow loudness, not the decibel spectrum alone", () => {
  it("digital silence and faint noise below the speech threshold leave the bars (almost) flat", () => {
    expect(maxBar(0, 0)).toBe(0);
    expect(maxBar(1 / 128)).toBe(0); // well below the detector's threshold: flat (the old bars drew 180/255 = 0.71 here)
    // Just above the detector's threshold: under a third of the old height (0.71).
    expect(maxBar(2 / 128)).toBeLessThan(0.21);
    expect(DEFAULT_VAD.minThreshold).toBeLessThan(2 / 128);
  });
  it("speech-level sound still lifts them fully", () => {
    expect(maxBar(0.07)).toBeCloseTo(180 / 255, 5);
    expect(maxBar(0.2)).toBeCloseTo(180 / 255, 5);
  });
  it("loudness still reports the waveform as before", () => {
    expect(new Meter(fakeCtx(0.1, 0)).read(emptyLevels(), 48_000).rms).toBeCloseTo(0.3, 1);
  });
});
