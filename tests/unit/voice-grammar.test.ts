import { describe, expect, it } from "vitest";
import { inVoice, inVoiceByScript } from "@/server/voice/voice-grammar";
import { GENTLE_PACE, soundsLow } from "@/server/voice/situation";

// Behaviour under test: the assistant's own Hindi forms match the voice the elder chose; gentle pace only follows the person's own words.
describe("voice grammar", () => {
  it("switches first-person Hindi to masculine only for the man's voice", () => {
    expect(inVoice("मैं याद दिलाऊँगी, मैं सुन रही हूँ", "hi-IN", "male")).toBe("मैं याद दिलाऊँगा, मैं सुन रहा हूँ");
    expect(inVoice("मैं सुन रही हूँ", "hi-IN", "female")).toBe("मैं सुन रही हूँ");
    expect(inVoice("I am listening", "en-IN", "male")).toBe("I am listening");
    expect(inVoiceByScript("मैं बता सकी हूँ", "male")).toBe("मैं बता सका हूँ");
  });
});

describe("gentle situation", () => {
  it("detects low mood from the person's own words, nothing more", () => {
    expect(soundsLow("I feel very lonely today")).toBe(true);
    expect(soundsLow("What is the time")).toBe(false);
    expect(GENTLE_PACE).toBeLessThan(1);
  });
});

describe("voice grammar: more first-person forms", () => {
  it("covers not-heard and not-recording lines", () => {
    expect(inVoice("मैं सुन नहीं पाई। मैं रिकॉर्ड नहीं करती।", "hi-IN", "male")).toBe("मैं सुन नहीं पाया। मैं रिकॉर्ड नहीं करता।");
    expect(inVoice("लिखी जा सकती है जी।", "hi-IN", "male")).toBe("लिखी जा सकती है जी।");
  });
});
