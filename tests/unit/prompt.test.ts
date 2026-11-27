import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/server/voice/prompt";

// The prompt is a second safety layer, not the only one; these pin the commitments that must not silently disappear.
describe("buildSystemPrompt", () => {
  const prompt = buildSystemPrompt({ elderName: "Lakshmi (synthetic)", language: "te-IN" });

  it("addresses the elder by given name only (no demo label) and names the detected language", () => {
    expect(prompt).toContain("Lakshmi");
    expect(prompt).not.toContain("(synthetic)");
    expect(prompt).toContain("Telugu");
  });

  it("does not claim a language was detected when it was not (typed Latin text)", () => {
    const undetected = buildSystemPrompt({ elderName: "Lakshmi (synthetic)", language: null });
    expect(undetected).not.toMatch(/detected as/i);
    expect(undetected).toMatch(/not detected/i);
    expect(undetected).toMatch(/most recent message/i);
  });

  it("makes the latest message decide the reply language, even if earlier turns used another", () => {
    expect(prompt).toMatch(/most recent message/i);
    expect(prompt).toMatch(/even if earlier messages/i);
  });

  it("says it cannot check medicine records instead of claiming to forget", () => {
    expect(prompt).toMatch(/cannot check .*(records|history)/i);
  });

  it("forbids claiming anything was saved or anyone was notified in this build", () => {
    expect(prompt).toMatch(/cannot save/i);
    expect(prompt).toMatch(/never say .*(saved|recorded|notified)/i);
  });

  it("forbids suggesting what causes a symptom, including blaming a medicine", () => {
    expect(prompt).toMatch(/never say or suggest what causes a symptom/i);
    expect(prompt).toMatch(/medicine.*(making|causing)/i);
  });

  it("forbids diagnosis and dosage advice", () => {
    expect(prompt).toMatch(/never diagnose/i);
    expect(prompt).toMatch(/dose|dosage/i);
  });

  it("points urgent situations to the Call 112 button without promising help", () => {
    expect(prompt).toContain("112");
    expect(prompt).toMatch(/never say .*help is (coming|on the way)/i);
  });

  it("asks for short spoken replies in native script", () => {
    expect(prompt).toMatch(/two short sentences/i);
    expect(prompt).toMatch(/script/i);
  });
});
