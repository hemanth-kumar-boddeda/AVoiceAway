import { describe, expect, it } from "vitest";
import { languageFromScript, languageFromText, replyDirective, resolveLanguage } from "@/server/voice/language";

describe("resolveLanguage", () => {
  it("keeps supported detected languages", () => {
    expect(resolveLanguage("te-IN", "en-IN")).toBe("te-IN");
    expect(resolveLanguage("hi-IN", "te-IN")).toBe("hi-IN");
    expect(resolveLanguage("en-IN", "te-IN")).toBe("en-IN");
  });

  it("maps a bare language prefix", () => {
    expect(resolveLanguage("te", "en-IN")).toBe("te-IN");
  });

  it("falls back to the household language when detection is missing, 'unknown', or unsupported", () => {
    expect(resolveLanguage(null, "te-IN")).toBe("te-IN");
    expect(resolveLanguage("unknown", "hi-IN")).toBe("hi-IN");
    expect(resolveLanguage("ta-IN", "te-IN")).toBe("te-IN");
  });

  it("ends at English when even the fallback is unsupported", () => {
    expect(resolveLanguage("ta-IN", "ta-IN")).toBe("en-IN");
  });
});

describe("languageFromScript", () => {
  it("recognises Telugu and Devanagari text", () => {
    expect(languageFromScript("నమస్తే, మీరు ఎలా ఉన్నారు?")).toBe("te-IN");
    expect(languageFromScript("नमस्ते, आप कैसे हैं?")).toBe("hi-IN");
  });

  it("goes by the majority script when English words are mixed in", () => {
    expect(languageFromScript("నేను మార్నింగ్ BP tablet వేసుకున్నా, టైర్డ్ గా ఉంది")).toBe("te-IN");
  });

  it("returns null for Latin text (English, Tenglish and Hinglish cannot be told apart by script), empty text and digits", () => {
    expect(languageFromScript("I took my tablet")).toBeNull();
    expect(languageFromScript("Nenu morning BP tablet vesukunna")).toBeNull();
    expect(languageFromScript("")).toBeNull();
    expect(languageFromScript("112 !!!")).toBeNull();
  });
});

describe("replyDirective", () => {
  it("names the language and script for detected languages", () => {
    expect(replyDirective("en-IN")).toBe("[Reply in English.]");
    expect(replyDirective("te-IN")).toBe("[Reply in Telugu, in Telugu script.]");
    expect(replyDirective("hi-IN")).toBe("[Reply in Hindi, in Devanagari script.]");
  });

  it("falls back to 'same language as the message' when nothing was detected", () => {
    expect(replyDirective(null)).toBe("[Reply in the same language as the message above.]");
  });
});

describe("languageFromText (typed text)", () => {
  it("recognises English by its everyday function words, and Telugu and Hindi by script", () => {
    expect(languageFromText("I have a mild headache today")).toBe("en-IN");
    expect(languageFromText("Suddenly I have the worst headache of my life and my vision is blurry")).toBe("en-IN");
    expect(languageFromText("Did I take my blood pressure tablet yesterday?")).toBe("en-IN");
    expect(languageFromText("నమస్తే")).toBe("te-IN");
    expect(languageFromText("नमस्ते")).toBe("hi-IN");
  });

  it("leaves romanized Telugu and Hindi, and very short text, as not detected", () => {
    expect(languageFromText("Nenu morning BP tablet vesukunna, kaani koncham tired ga undi")).toBeNull();
    expect(languageFromText("Maine subah BP ki goli kha li hai, lekin thodi thakaan lag rahi hai")).toBeNull();
    expect(languageFromText("hello AVoiceAway")).toBeNull();
    expect(languageFromText("")).toBeNull();
  });
});
