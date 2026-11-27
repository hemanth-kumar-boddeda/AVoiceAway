import { describe, expect, it } from "vitest";
import { endedWithQuestion, parseStructuredReply, shapeReply } from "@/server/voice/reply-contract";

const json = (o: object) => JSON.stringify(o);

describe("parseStructuredReply", () => {
  it("reads the contract, including inside a code fence", () => {
    expect(parseStructuredReply(json({ mode: "listen", emotion: "soft", text: "ఊ... అవునా." }))).toEqual({ mode: "listen", emotion: "soft", text: "ఊ... అవునా." });
    expect(parseStructuredReply("```json\n" + json({ mode: "ask", emotion: "warm", text: "ఏం తిన్నారు?" }) + "\n```").mode).toBe("ask");
  });
  it("uses safe defaults for unknown mode or emotion and strips directions from the words", () => {
    expect(parseStructuredReply(json({ mode: "banter", emotion: "ecstatic", text: "[sighs] Hello (laughs)" }))).toEqual({ mode: "continue", emotion: "warm", text: "Hello" });
  });
  it("speaks plain text from a model that ignored the format", () => {
    expect(parseStructuredReply("అయ్యో, అలా అయిందా.")).toEqual({ mode: "continue", emotion: "warm", text: "అయ్యో, అలా అయిందా." });
  });
  it("never reads half-formed JSON as braces and keys", () => {
    const r = parseStructuredReply('{"mode":"ask","emotion":"warm","text":"ఏం చేశారు');
    expect(r.text).not.toMatch(/[{}"]|mode|emotion/);
  });
});

describe("shapeReply: rules the code enforces", () => {
  it("a listen reply carries no question", () => {
    expect(shapeReply({ mode: "listen", emotion: "warm", text: "అవునా. ఇంకా ఏమైంది?" }, false).text).toBe("అవునా.");
  });
  it("no question straight after a question, but a comfort reply may still ask", () => {
    expect(shapeReply({ mode: "ask", emotion: "warm", text: "బాగుంది. ఏం తిన్నారు?" }, true)).toEqual({ mode: "continue", emotion: "warm", text: "బాగుంది." });
    expect(shapeReply({ mode: "comfort", emotion: "soft", text: "అయ్యో. ఎప్పటినుంచి?" }, true).text).toBe("అయ్యో. ఎప్పటినుంచి?");
  });
  it("keeps the question when nothing else would be left to say", () => {
    expect(shapeReply({ mode: "ask", emotion: "warm", text: "ఏం తిన్నారు?" }, true).text).toBe("ఏం తిన్నారు?");
  });
  it("still allows at most one question", () => {
    expect(shapeReply({ mode: "ask", emotion: "warm", text: "ఎక్కడ? ఎప్పటినుంచి?" }, false).text).toBe("ఎక్కడ?");
  });
  it("endedWithQuestion", () => {
    expect(endedWithQuestion("ఏం తిన్నారు?")).toBe(true);
    expect(endedWithQuestion("బాగుంది.")).toBe(false);
    expect(endedWithQuestion(undefined)).toBe(false);
  });
});
