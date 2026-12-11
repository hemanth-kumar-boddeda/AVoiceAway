import { describe, expect, it } from "vitest";
import { createVad, voiceTuning } from "@/lib/vad";

/** 85 ms steps: the browser delivers 4096 samples at 48 kHz. */
const feed = (vad: ReturnType<typeof createVad>, rms: number, ms: number) => {
  const events: string[] = [];
  for (let t = 0; t < ms; t += 85) {
    const e = vad.step(rms, 85);
    if (e) events.push(e);
  }
  return events;
};
const OFF = { fast: false, endSilenceMs: 1600, bargeHoldMs: 300 };

describe("VOICE_FAST", () => {
  it("is off by default, and thresholds are ignored while it is off", () => {
    expect(voiceTuning({})).toEqual(OFF);
    expect(voiceTuning({ VOICE_END_SILENCE_MS: "900", VOICE_BARGE_HOLD_MS: "300" })).toEqual(OFF);
  });
  it("selects no faster threshold unless one is named", () => {
    expect(voiceTuning({ VOICE_FAST: "1" })).toEqual({ ...OFF, fast: true });
  });
  it.each([900, 1200, 1600])("accepts %i ms of end silence", (ms) => {
    expect(voiceTuning({ VOICE_FAST: "1", VOICE_END_SILENCE_MS: String(ms) }).endSilenceMs).toBe(ms);
  });
  it.each([300, 450])("accepts %i ms of barge-in hold", (ms) => {
    expect(voiceTuning({ VOICE_FAST: "1", VOICE_BARGE_HOLD_MS: String(ms) }).bargeHoldMs).toBe(ms);
  });
  it("falls back to the safe default for values outside the tested range", () => {
    expect(voiceTuning({ VOICE_FAST: "1", VOICE_END_SILENCE_MS: "200", VOICE_BARGE_HOLD_MS: "abc" })).toEqual({ ...OFF, fast: true });
  });
});

describe("slow speech with a short endpoint", () => {
  const patient = { endSilenceMs: 900, patient: { afterPauseMs: 500, endSilenceMs: 1600 } };
  it("ends a fluent sentence after the short silence", () => {
    const v = createVad(patient);
    feed(v, 0.1, 1000);
    expect(feed(v, 0.004, 1000)).toEqual(["speech_end"]);
    expect(v.endSilence).toBeGreaterThanOrEqual(900);
    expect(v.endSilence).toBeLessThan(1000);
  });
  it("turns patient once the speaker has paused and carried on, so a later long pause does not cut them off", () => {
    const v = createVad(patient);
    feed(v, 0.1, 800);
    expect(feed(v, 0.004, 700)).toEqual([]);
    feed(v, 0.1, 500);
    expect(feed(v, 0.004, 1300)).toEqual([]); // longer than 900, still the same utterance
    expect(feed(v, 0.004, 500)).toEqual(["speech_end"]);
  });
  it("starts the next utterance on the short endpoint again", () => {
    const v = createVad(patient);
    feed(v, 0.1, 800);
    feed(v, 0.004, 700);
    feed(v, 0.1, 500);
    feed(v, 0.004, 1800);
    feed(v, 0.1, 800);
    expect(feed(v, 0.004, 1000)).toEqual(["speech_end"]);
  });
  it("does not adapt without the setting (flag off)", () => {
    const v = createVad();
    feed(v, 0.1, 800);
    expect(feed(v, 0.004, 1500)).toEqual([]);
    expect(feed(v, 0.004, 200)).toEqual(["speech_end"]);
  });
  it("reports no closing silence when an utterance is cut at the maximum length", () => {
    const v = createVad({ maxUtteranceMs: 1000 });
    feed(v, 0.1, 1100);
    expect(v.endSilence).toBe(0);
  });
});

