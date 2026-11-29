import { describe, expect, it } from "vitest";
import { detectUrgent } from "@/server/voice/urgent";

// Phase 8 review (29 Nov): ongoing emergencies phrased as "not going away" or "since last night", and romanized falls or
// breathing, were missed, so the family was never alerted. Fixed lines below must raise guidance; the guards must not.
describe("ongoing and romanized emergencies are recognised", () => {
  it.each([
    ["My chest pain is not going away", "chest"],
    ["My chest pain isn't easing", "chest"],
    ["I've had chest pain since last night", "chest"],
    ["ఛాతీ నొప్పి తగ్గడం లేదు", "chest"],
    ["कल से सीने में दर्द है", "chest"],
    ["oopiri aadatledu", "breathing"],
    ["main gir gayi, uth nahi pa rahi", "fall"],
    ["nenu padipoyanu, levalekapotunna", "fall"],
    ["I fell in the bathroom, my hip hurts a lot", "fall"],
  ])("%s", (text, kind) => {
    expect(detectUrgent(text)).toEqual({ urgent: true, kind });
  });
});

describe("guards: these must stay quiet", () => {
  it.each([
    "I had chest pain last night but it is gone now",
    "My chest pain went away",
    "I have no chest pain",
    "My husband had chest pain yesterday",
    "I fell last week, my hip hurts a little",
    "I fell asleep early, my back hurts from the chair",
    "If I get chest pain I will call you",
    "ఛాతీ నొప్పి తగ్గింది",
    "छाती में दर्द नहीं है",
    "I can't get up early these days",
  ])("%s", (text) => {
    expect(detectUrgent(text).urgent).toBe(false);
  });
});
