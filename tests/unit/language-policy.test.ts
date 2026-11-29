import { describe, expect, it } from "vitest";
import { conversationLanguage, replyMatchesLanguage } from "@/server/voice/language";

// Behaviour under test: the conversation keeps the language the elder chose; one utterance's detected language (names, medicines,
// numbers, borrowed English words) never switches it; only an explicit request or the first "which language" question can.
describe("conversationLanguage", () => {
  it("keeps Telugu when the recogniser reports English for a name", () => {
    expect(conversationLanguage({ chosen: "te-IN", detected: "en-IN" })).toBe("te-IN");
  });
  it("keeps Hindi for a medicine name, a number or Hinglish detected as English", () => {
    expect(conversationLanguage({ chosen: "hi-IN", detected: "en-IN" })).toBe("hi-IN");
    expect(conversationLanguage({ chosen: "hi-IN", detected: null })).toBe("hi-IN");
  });
  it("keeps English when the elder chose English, even if a Telugu word is heard", () => {
    expect(conversationLanguage({ chosen: "en-IN", detected: "te-IN" })).toBe("en-IN");
  });
  it("follows an explicit spoken change", () => {
    expect(conversationLanguage({ chosen: "te-IN", detected: "en-IN", explicit: "hi-IN" })).toBe("hi-IN");
  });
  it("follows what was heard only while the language is still being chosen", () => {
    expect(conversationLanguage({ chosen: "te-IN", detected: "hi-IN", choosing: true })).toBe("hi-IN");
  });
  it("falls back to English only when nothing is known", () => {
    expect(conversationLanguage({ chosen: null })).toBe("en-IN");
  });
});

describe("replyMatchesLanguage", () => {
  it("accepts Telugu script with a Latin name or one English word (Tenglish)", () => {
    expect(replyMatchesLanguage("బాగుంది Rajinikanth గారు, BP టాబ్లెట్ వేసుకున్నారా?", "te-IN")).toBe(true);
    expect(replyMatchesLanguage("అవునా, tablet వేసుకున్నారా?", "te-IN")).toBe(true);
  });
  it("accepts Devanagari with English words (Hinglish)", () => {
    expect(replyMatchesLanguage("अच्छा जी, आपने BP की tablet ली?", "hi-IN")).toBe(true);
  });
  it("rejects an English sentence when Telugu or Hindi was chosen", () => {
    expect(replyMatchesLanguage("Oh that is lovely, did you take your tablet this morning?", "te-IN")).toBe(false);
    expect(replyMatchesLanguage("Oh that is lovely, did you take your tablet this morning?", "hi-IN")).toBe(false);
  });
  it("rejects romanised Telugu (poor speech quality) and wrong-script replies", () => {
    expect(replyMatchesLanguage("Nenu baagunnanu mee tablet vesukunnara", "te-IN")).toBe(false);
    expect(replyMatchesLanguage("అవునా, చెప్పండి", "en-IN")).toBe(false);
    expect(replyMatchesLanguage("అవునా, చెప్పండి", "hi-IN")).toBe(false);
  });
  it("accepts a plain English reply for English", () => {
    expect(replyMatchesLanguage("Oh, that's lovely! What did she tell you?", "en-IN")).toBe(true);
  });
});
