import { describe, expect, it } from "vitest";
import { removeSaveClaims } from "@/server/care/claims";

describe("removeSaveClaims: the model may not say it saved, noted or told anyone", () => {
  it.each([
    ["Okay. I've noted that for you.", "Okay."],
    ["Sure, I have saved it. How was the tea?", "How was the tea?"],
    ["I will tell your daughter. Rest well.", "Rest well."],
    ["అలాగే, ఈరోజు sugar tablet వేసుకున్నారని రాసుకున్నాను.", "సరే."],
    ["అయ్యో. తలనొప్పి రాశాను. కాసేపు విశ్రాంతి తీసుకోండి.", "అయ్యో. కాసేపు విశ్రాంతి తీసుకోండి."],
    ["ठीक है, मैंने लिख लिया है।", "ठीक है।"],
    ["मैंने आपके बेटे को बता दिया।", "ठीक है।"],
  ])("%s", (input, expected) => {
    const out = removeSaveClaims(input, /[ఀ-౿]/.test(input) ? "te-IN" : /[ऀ-ॿ]/.test(input) ? "hi-IN" : "en-IN");
    expect(out.text).toBe(expected);
    expect(out.removed).toBe(true);
  });
  it.each(["Did you note it down yourself?", "అయ్యో, తలనొప్పిగా ఉందా?", "रात को नींद आई?", "I noticed you sounded tired.", "That sounds like a lovely morning."])("leaves ordinary replies alone: %s", (t) => {
    expect(removeSaveClaims(t, "en-IN")).toEqual({ text: t, removed: false });
  });
});
