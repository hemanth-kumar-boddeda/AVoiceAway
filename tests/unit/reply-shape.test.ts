import { describe, expect, it } from "vitest";
import { limitToOneQuestion } from "@/server/voice/reply-shape";

// Elderly listeners should be asked one thing at a time. The model is told so, but this guarantees it.
describe("limitToOneQuestion", () => {
  it("keeps the first question and drops trailing extra questions (Telugu, Hindi, English)", () => {
    expect(limitToOneQuestion("అయ్యో, తలనొప్పిగా ఉందా? ఎంత సేపటి నుంచి అలా ఉంది?")).toBe("అయ్యో, తలనొప్పిగా ఉందా?");
    expect(limitToOneQuestion("अरे, सिर में दर्द है क्या? कब से हो रहा है?")).toBe("अरे, सिर में दर्द है क्या?");
    expect(limitToOneQuestion("Oh no. Since when? Did you eat anything?")).toBe("Oh no. Since when?");
  });

  it("keeps statements that come after the first question, and drops only the later questions", () => {
    expect(limitToOneQuestion("Since when? I am here with you. Did you drink water?")).toBe("Since when? I am here with you.");
  });

  it("leaves replies with no question, or one question, exactly as they are", () => {
    expect(limitToOneQuestion("That sounds nice.")).toBe("That sounds nice.");
    expect(limitToOneQuestion("Did you sleep well?")).toBe("Did you sleep well?");
    expect(limitToOneQuestion("Since when, and did you eat?")).toBe("Since when, and did you eat?");
    expect(limitToOneQuestion("")).toBe("");
  });

  it("handles full-width question marks and never removes the Call 112 instruction", () => {
    expect(limitToOneQuestion("Are you alone？ Is anyone with you？")).toBe("Are you alone？");
    expect(limitToOneQuestion("Is it bad? Press the red Call 112 button now.")).toBe("Is it bad? Press the red Call 112 button now.");
  });
});
