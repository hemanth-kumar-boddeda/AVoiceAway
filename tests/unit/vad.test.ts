import { describe, expect, it } from "vitest";
import { createSustained, createVad } from "@/lib/vad";

const feed = (vad: ReturnType<typeof createVad>, rms: number, ms: number, step = 50) => {
  const events: string[] = [];
  for (let t = 0; t < ms; t += step) {
    const e = vad.step(rms, step);
    if (e) events.push(e);
  }
  return events;
};

describe("voice activity detection", () => {
  it("ignores a quiet room", () => {
    expect(feed(createVad(), 0.005, 5000)).toEqual([]);
  });
  it("starts on sustained voice, and waits through a natural pause before ending", () => {
    const v = createVad();
    expect(feed(v, 0.1, 1000)).toEqual(["speech_start"]);
    expect(feed(v, 0.004, 1000)).toEqual([]); // a one-second pause does not end it
    expect(feed(v, 0.1, 500)).toEqual([]); // and speech carries on
    expect(feed(v, 0.004, 1800)).toEqual(["speech_end"]);
  });
  it("discards a blip that is too short to be words", () => {
    const v = createVad({ minVoicedMs: 600 });
    expect(feed(v, 0.1, 200)).toEqual(["speech_start"]);
    expect(feed(v, 0.004, 2000)).toEqual(["discard"]);
  });
  it("does not start on a single click", () => {
    const v = createVad();
    expect(feed(v, 0.3, 50)).toEqual([]);
    expect(feed(v, 0.004, 1000)).toEqual([]);
  });
  it("cuts an endless utterance at the maximum length", () => {
    const v = createVad({ maxUtteranceMs: 3000 });
    expect(feed(v, 0.1, 3500).slice(0, 2)).toEqual(["speech_start", "speech_end"]);
  });
  it("learns the background level of a room", () => {
    const quiet = createVad();
    feed(quiet, 0.01, 3000);
    expect(quiet.noiseFloor).toBeGreaterThan(0.008);
  });
  it("can be told speech is already under way (an interruption)", () => {
    const v = createVad();
    v.forceSpeech();
    expect(v.speaking).toBe(true);
    expect(feed(v, 0.1, 600)).toEqual([]);
    expect(feed(v, 0.004, 1800)).toEqual(["speech_end"]);
  });
});

describe("sustained loudness", () => {
  it("needs the voice to hold, and resets on a gap", () => {
    const s = createSustained(() => 0.05, 400);
    expect([s.step(0.1, 200), s.step(0.1, 200)]).toEqual([false, true]);
    s.reset();
    expect([s.step(0.1, 200), s.step(0.01, 50), s.step(0.1, 200)]).toEqual([false, false, false]);
  });
});
