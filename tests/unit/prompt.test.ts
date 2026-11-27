import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/server/voice/prompt";

// The prompt is a second safety layer, not the only one; these pin the commitments that must not silently disappear.
describe("buildSystemPrompt", () => {
  const prompt = buildSystemPrompt({ elderName: "Lakshmi (synthetic)", language: "te-IN" });

  it("addresses the elder and names the language", () => {
    expect(prompt).toContain("Lakshmi (synthetic)");
    expect(prompt).toContain("Telugu");
  });

  it("forbids claiming anything was saved or anyone was notified in this build", () => {
    expect(prompt).toMatch(/cannot save/i);
    expect(prompt).toMatch(/never say .*(saved|recorded|notified)/i);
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
