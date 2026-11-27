import { describe, expect, it } from "vitest";
import { effectiveEmotion, renderForSpeech, spokenNumbers, stripDirections } from "@/server/voice/speech";

describe("stripDirections: nothing like a tag or stage direction may be read aloud", () => {
  it.each([
    ["[sighs] I am here", "I am here"],
    ["Oh <laugh> that is funny", "Oh that is funny"],
    ["Haha (laughs) lovely", "Haha lovely"],
    ["**Good** morning", "Good morning"],
    ["అవునా [softly] చెప్పండి", "అవునా చెప్పండి"],
  ])("%s", (input, expected) => expect(stripDirections(input)).toBe(expected));
  it("keeps ordinary parentheses", () => expect(stripDirections("BP (blood pressure) tablet")).toBe("BP (blood pressure) tablet"));
});

describe("delivery", () => {
  it("adds only the tested tags, never for neutral, warm, joy or calm", () => {
    expect(renderForSpeech("ఓహో, భలే!", "amused", "te-IN")).toBe("[laughs] ఓహో, భలే!");
    expect(renderForSpeech("అయ్యో, నేను ఇక్కడే ఉన్నాను.", "soft", "te-IN")).toBe("[softly] అయ్యో, నేను ఇక్కడే ఉన్నాను.");
    for (const e of ["neutral", "warm", "joy", "calm"] as const) expect(renderForSpeech("అవునా.", e, "te-IN")).toBe("అవునా.");
  });
  it("never laughs near pain, loss or loneliness: laughter becomes a soft tone", () => {
    expect(effectiveEmotion("my knee has pain", "amused")).toBe("soft");
    expect(renderForSpeech("అయ్యో, నొప్పి ఉందా", "amused", "te-IN")).toBe("[softly] అయ్యో, నొప్పి ఉందా");
    expect(renderForSpeech("so sorry about the funeral", "amused", "en-IN")).toMatch(/^\[softly\]/);
  });
  it("removes tags the model wrote itself, so they cannot be spoken", () => {
    expect(renderForSpeech("[sighs] ok [whispers] fine", "warm", "en-IN")).toBe("ok fine");
  });
  it("says 112 in words, per language", () => {
    expect(spokenNumbers("press 112 now", "en-IN")).toBe("press one one two now");
    expect(spokenNumbers("112 నొక్కండి", "te-IN")).toBe("ఒకటి ఒకటి రెండు నొక్కండి");
    expect(spokenNumbers("बटन 112 दबाइए", "hi-IN")).toBe("बटन एक एक दो दबाइए");
    expect(spokenNumbers("room 1120 and 3.112", "en-IN")).toBe("room 1120 and 3.112");
  });
});
