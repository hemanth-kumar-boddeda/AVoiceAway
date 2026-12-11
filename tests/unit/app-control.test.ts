import { describe, expect, it } from "vitest";
import { appControlReply, detectAppControl } from "@/server/voice/app-control";

describe("spoken app control", () => {
  it.each([
    ["open my day", { kind: "navigate", to: "day" }],
    ["నా రోజు చూపించండి", { kind: "navigate", to: "day" }],
    ["मेरा दिन खोलो", { kind: "navigate", to: "day" }],
    ["go back", { kind: "navigate", to: "back" }],
    ["వెనక్కి వెళ్ళండి", { kind: "navigate", to: "back" }],
    ["more options", { kind: "navigate", to: "more" }],
    ["take me home", { kind: "navigate", to: "home" }],
    ["dark mode", { kind: "theme", mode: "dark" }],
    ["డార్క్ మోడ్", { kind: "theme", mode: "dark" }],
    ["light mode please", { kind: "theme", mode: "light" }],
    ["system theme", { kind: "theme", mode: "system" }],
    ["what can you do", { kind: "help" }],
    ["నువ్వు ఏం చేయగలవు", { kind: "help" }],
  ])("%s", (said, want) => expect(detectAppControl(said)).toEqual(want));

  it.each([
    "నేను ఈరోజు డే సెంటర్ కి వెళ్ళి వచ్చాను, చాలా బాగుంది",
    "it is dark outside and I feel a bit low today",
    "my son will go back to Hyderabad tomorrow",
    "ఈరోజు వెలుగు తక్కువగా ఉంది కదా",
    "I want more tea",
    "hello",
    "",
  ])("leaves ordinary conversation alone: %s", (said) => expect(detectAppControl(said)).toBeNull());

  it("answers in fixed words in the language chosen, and never claims anything was saved or sent", () => {
    for (const c of [{ kind: "help" }, { kind: "theme", mode: "dark" }, { kind: "navigate", to: "day" }] as const)
      for (const l of ["te-IN", "hi-IN", "en-IN"] as const) expect(appControlReply(c, l)).not.toMatch(/saved|noted|sent|informed|రాసుకున్నా|సేవ్/i);
    expect(appControlReply({ kind: "help" }, "te-IN")).toContain("112");
  });
});
