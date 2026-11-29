import { describe, expect, it } from "vitest";
import { detectSessionControl } from "@/server/voice/session-control";

describe("spoken session control", () => {
  it.each(["goodbye", "Bye!", "okay, that's all", "that is enough, thank you", "bas karo", "ఇక చాలు", "చాలు", "ఆపండి", "ठीक है, बस", "बंद करो", "alvida", "stop"])("ends on %s", (t) => {
    expect(detectSessionControl(t)).toBe("end");
  });
  it.each(["say that again", "repeat", "once more please", "phir se bolo", "dobara boliye", "మళ్ళీ చెప్పండి", "फिर से बोलिए", "malli cheppandi"])("repeats on %s", (t) => {
    expect(detectSessionControl(t)).toBe("repeat");
  });
  it.each([
    "should I stop taking my BP tablet",
    "I took my tablet and now I want to stop worrying",
    "bas ek tablet baaki hai aur mujhe chakkar aa raha hai",
    "the doctor said stop the sugar tablet",
    "నేను ఈ రోజు ట్యాబ్లెట్ వేసుకున్నాను",
    "good morning",
    "",
  ])("leaves a real sentence alone: %s", (t) => {
    expect(detectSessionControl(t)).toBeNull();
  });
});
