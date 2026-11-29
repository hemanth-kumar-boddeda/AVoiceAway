import { describe, expect, it } from "vitest";
import { isMedicationAdviceRequest } from "@/server/care/advice";
import { NOT_A_REPORT } from "@/server/care/intent";

// Phase 8 review (29 Nov), healthcare reviewer.
describe("a lookup followed by a request for advice is still a request for advice", () => {
  it.each([
    "Did I take my sugar tablet? Should I take one more?",
    "Have I taken the BP tablet. Can I take another now?",
  ])("%s", (t) => {
    expect(isMedicationAdviceRequest(t, true)).toBe(true);
  });
  it.each([
    "Did I take my sugar tablet?",
    "How many tablets did I take today?",
    "Did I take my BP tablet this morning, and when did I take it?",
  ])("a pure history question stays a lookup: %s", (t) => {
    expect(isMedicationAdviceRequest(t, true)).toBe(false);
  });
});

describe("a plan to take a medicine is not a report that it was taken", () => {
  it.each([
    "I will take my BP tablet after lunch",
    "I'll take the sugar tablet later",
    "I am going to take my tablet tonight",
    "BP మాత్ర తర్వాత వేసుకుంటా",
    "मैं बीपी की गोली बाद में लूँगा",
  ])("%s", (t) => {
    expect(NOT_A_REPORT.test(t)).toBe(true);
  });
  it.each([
    "I took my BP tablet after lunch",
    "Nenu morning BP tablet vesukunna",
    "मैंने बीपी की गोली ले ली",
  ])("a real report is still a report: %s", (t) => {
    expect(NOT_A_REPORT.test(t)).toBe(false);
  });
});
