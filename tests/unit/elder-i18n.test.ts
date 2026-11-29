import { describe, expect, it } from "vitest";
import { greeting, WORDS } from "@/app/elder/i18n";

const TELUGU = /[ఀ-౿]/;
const DEVANAGARI = /[ऀ-ॿ]/;
const keys = Object.keys(WORDS["en-IN"]) as (keyof (typeof WORDS)["en-IN"])[];

describe("elder screen words", () => {
  it("every control has text in every language", () => {
    for (const lang of ["en-IN", "hi-IN", "te-IN"] as const) for (const k of keys) expect(WORDS[lang][k].trim().length, `${lang}.${k}`).toBeGreaterThan(0);
  });
  it("Telugu and Hindi are in their own scripts, not English left in", () => {
    for (const k of keys) {
      expect(TELUGU.test(WORDS["te-IN"][k]), `te.${k}`).toBe(true);
      expect(DEVANAGARI.test(WORDS["hi-IN"][k]), `hi.${k}`).toBe(true);
    }
  });
  it("keeps the step counter placeholder and the emergency number", () => {
    for (const lang of ["en-IN", "hi-IN", "te-IN"] as const) {
      expect(WORDS[lang].obStep).toContain("{n}");
      expect(WORDS[lang].call112).toContain("112");
    }
  });
  it("addresses the elder in their own form", () => {
    expect(greeting("en-IN", "Lakshmi", "respectful")).toBe("Namaste, Lakshmi");
    expect(greeting("en-IN", "Lakshmi (synthetic)", "respectful")).toBe("Namaste, Lakshmi");
    expect(greeting("te-IN", "Lakshmi", "respectful")).toBe("నమస్కారం, Lakshmi గారు");
    expect(greeting("te-IN", "Lakshmi", "amma")).toContain("అమ్మా");
    expect(greeting("hi-IN", "Lakshmi", "respectful")).toBe("नमस्ते, Lakshmi जी");
  });
});
