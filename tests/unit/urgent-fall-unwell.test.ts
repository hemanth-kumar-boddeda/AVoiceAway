import { describe, expect, it } from "vitest";
import { detectUrgent } from "@/server/voice/urgent";

// A fall on its own, and sudden dizziness or drowsiness, tell the family. Near-misses must stay quiet.
describe("fall on its own and unwell", () => {
  it.each([
    ["I fell down", "fall"],
    ["I fall down", "fall"],
    ["నేను పడిపోయాను", "fall"],
    ["मैं गिर गई", "fall"],
    ["nenu kindha padipoyanu", "fall"],
    ["I feel drowsy", "unwell"],
    ["I am feeling very dizzy", "unwell"],
    ["I can't stay awake", "unwell"],
    ["నాకు తల తిరుగుతోంది", "unwell"],
    ["मुझे चक्कर आ रहे हैं", "unwell"],
  ])("alerts: %s", (t, kind) => expect(detectUrgent(t)).toEqual({ urgent: true, kind }));

  it.each(["I fell asleep", "I fell in love with this song", "I fell, but it doesn't hurt", "I was dizzy yesterday", "I am not dizzy", "my neighbour fell down", "what if I fall down", "The price fell", "I feel tired"])(
    "quiet: %s",
    (t) => expect(detectUrgent(t).urgent).toBe(false),
  );
});
