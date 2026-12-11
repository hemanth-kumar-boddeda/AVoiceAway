import { describe, expect, it } from "vitest";
import { createBargeDetector } from "@/lib/vad";
import { detectSessionControl } from "@/server/voice/session-control";

// Levels are raw waveform RMS (0 to 1), the same units for microphone and reply audio, in 85 ms chunks (4096 samples at 48 kHz).
// Spoken reply: about 0.12. Person at normal volume near the phone: about 0.07, with syllable gaps. No microphone amplification.
const DT = 85;
const REPLY = 0.12;
const SPEECH = [0.08, 0.07, 0.02, 0.09, 0.06, 0.07, 0.015, 0.08];

function run(d: ReturnType<typeof createBargeDetector>, mic: number[], play: number) {
  return mic.findIndex((m) => d.step(m, play, DT));
}
const echo = (ratio: number, n = 60) => Array.from({ length: n }, (_, i) => REPLY * ratio * (i % 3 ? 1 : 1.3));

describe("talking over the reply", () => {
  it.each([0, 0.05, 0.15, 0.3])("never interrupts itself on its own echo (coupling %s)", (ratio) => {
    expect(run(createBargeDetector(300), echo(ratio), REPLY)).toBe(-1);
  });

  it.each([0, 0.05, 0.15])("is interrupted by normal speech within about half a second (echo coupling %s)", (ratio) => {
    const d = createBargeDetector(300);
    run(d, echo(ratio, 12), REPLY);
    const at = run(d, SPEECH.map((s) => s + REPLY * ratio), REPLY);
    expect(at).toBeGreaterThanOrEqual(0);
    expect((at + 1) * DT).toBeLessThanOrEqual(600);
  });

  it("is not interrupted by a cough or a door", () => {
    const d = createBargeDetector(300);
    run(d, echo(0.05, 12), REPLY);
    expect(run(d, [0.2, 0.25, 0.01, 0.005, 0.005, 0.005], REPLY)).toBe(-1);
  });

  it("hears speech while the reply is still being made, when nothing is playing", () => {
    expect(run(createBargeDetector(300), SPEECH, 0)).toBeGreaterThanOrEqual(0);
    expect(run(createBargeDetector(300), Array(40).fill(0.01), 0)).toBe(-1);
  });
});

describe("wait is not goodbye", () => {
  it.each(["ఆగు", "ఆగండి", "ఒక్క నిమిషం", "ఉండండి", "చాలు", "ఆపు", "wait", "one minute", "stop", "रुको", "एक मिनट"])("%s pauses", (t) => {
    expect(detectSessionControl(t)).toBe("pause");
  });
  it.each(["ఇక చాలు", "తర్వాత మాట్లాడదాం", "goodbye", "stop listening"])("%s ends", (t) => {
    expect(detectSessionControl(t)).toBe("end");
  });
});
