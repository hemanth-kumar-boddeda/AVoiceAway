import { describe, expect, it } from "vitest";
import { detectAppControl } from "@/server/voice/app-control";
import { detectSessionControl } from "@/server/voice/session-control";
import { looksLikeWellnessNote } from "@/server/care/wellness";
import { isMemoryCorrection } from "@/server/care/memory";

describe("wellness words in romanized Telugu and Hindi", () => {
  it.each(["Nenu BP tablet vesukunna, alasipoyanu", "BP tablet ayipoyindi, konchem tala tiruguthundi", "aaj thaka hua hoon", "sar dard hai", "అలసిపోయాను"])("%s", (s) => expect(looksLikeWellnessNote(s)).toBe(true));
  it.each(["I went to the bank", "nenu bazaar vellanu"])("does not fire on %s", (s) => expect(looksLikeWellnessNote(s)).toBe(false));
});

describe("natural spoken app commands", () => {
  it.each([
    ["my day ki vellu", { kind: "navigate", to: "day" }],
    ["ippudu home ki vellu", { kind: "navigate", to: "home" }],
    ["can you go back", { kind: "navigate", to: "back" }],
    ["make it dark please", { kind: "theme", mode: "dark" }],
  ])("%s", (s, want) => expect(detectAppControl(s)).toEqual(want));
  it.each(["I want to go home to my daughter tomorrow", "can you tell me a story"])("leaves conversation alone: %s", (s) => expect(detectAppControl(s)).toBeNull());
});

describe("natural ways to stop", () => {
  it.each(["I'm done talking now", "inka matladanu", "that's it for today"])("%s ends", (s) => expect(detectSessionControl(s)).toBe("end"));
  it.each(["I am done with my tablets, should I stop", "inka matladanu ante emi"])("does not end on a longer sentence: %s", (s) => expect(detectSessionControl(s)).toBeNull());
});

describe("correcting something remembered", () => {
  const stored = [{ label: "daughter", value: "Lakshmi" }];
  it.each(["actually her name is Padma not Lakshmi", "no no, my daughter is Padma, not Lakshmi", "correction, it's Padma not Lakshmi"])("%s", (s) => expect(isMemoryCorrection(s, stored)).toBe(true));
  it("needs something stored that the sentence is about", () => {
    expect(isMemoryCorrection("actually her name is Padma not Lakshmi", [])).toBe(false);
    expect(isMemoryCorrection("actually I had two idlis, not one", stored)).toBe(false);
  });
});
