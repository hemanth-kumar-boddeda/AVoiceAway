import { describe, expect, it } from "vitest";
import { checkProposal, isMemoryRequest, mentionsHealth } from "@/server/care/memory";

describe("memory request detection", () => {
  it.each([
    "remember that my daughter is Priya",
    "please keep in mind my grandson comes on Sunday",
    "నా కూతురు పేరు ప్రియ, గుర్తుంచుకో",
    "मेरी बेटी का नाम प्रिया है, याद रखना",
    "what do you remember about me",
    "forget my daughter",
    "మర్చిపో",
  ])("recognises %s", (t) => expect(isMemoryRequest(t)).toBe(true));

  it.each(["do you remember my name?", "I don't forget things", "good morning", "I took my tablet", "I can't remember where I kept my glasses?"])("ignores %s", (t) =>
    expect(isMemoryRequest(t)).toBe(false),
  );
});

describe("memory proposal validation", () => {
  const say = "remember that my daughter is Priya";
  it("accepts a grounded value from the closed list", () => expect(checkProposal(say, { op: "remember", kind: "family", label: "daughter", value: "Priya" })).toEqual({ kind: "family", label: "daughter", value: "Priya" }));
  it("rejects a kind outside the closed list", () => expect(checkProposal(say, { op: "remember", kind: "medical", label: "daughter", value: "Priya" })).toBeNull());
  it("rejects invented values", () => expect(checkProposal(say, { op: "remember", kind: "family", label: "daughter", value: "Lakshmi" })).toBeNull());
  it("rejects overlong values", () => expect(checkProposal(`remember ${"Priya ".repeat(40)}`, { op: "remember", kind: "family", label: "a", value: "Priya ".repeat(40) })).toBeNull());
  it("rejects health content even when the model proposes it", () => expect(checkProposal("remember that I take BP tablet daily", { op: "remember", kind: "routine", label: "daily", value: "BP tablet daily" })).toBeNull());
  it("rejects non-objects and op none", () => {
    expect(checkProposal(say, null)).toBeNull();
    expect(checkProposal(say, { op: "none" })).toBeNull();
  });
  it("detects health words in three languages", () => {
    expect(mentionsHealth("my sugar is high")).toBe(true);
    expect(mentionsHealth("నాకు జ్వరం")).toBe(true);
    expect(mentionsHealth("मुझे दर्द है")).toBe(true);
    expect(mentionsHealth("my daughter Priya visits on Sunday")).toBe(false);
  });
});
