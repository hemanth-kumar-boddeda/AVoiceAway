import { describe, expect, it } from "vitest";
import { detectAppControl } from "@/server/voice/app-control";
import { myDayAsk } from "@/server/care/my-day-speech";
import { settingsAsk } from "@/server/care/settings-speech";
import { naturalTelugu } from "@/server/voice/telugu-style";
import { buildSystemPrompt } from "@/server/voice/prompt";
import { createSarvamTts } from "@/server/providers/sarvam";

// Found in the first human Telugu acceptance (2026-12-12). Generalised: unseen paraphrases, not the exact reported sentence.
describe("a request to see the day is the day overview, never the medicine list", () => {
  it.each([
    "నా రోజు ఎలా ఉందో చూపించు", "నా రోజు చూపించండి", "నా రోజు తెరవండి", "నా రోజు ఎలా ఉందో చూపించండి దయచేసి", "ఈ రోజు నా రోజు ఎలా ఉందో చూపించు",
    "show me my day", "how is my day looking, show me", "naa roju ela undo chupinchu", "mera din dikhao", "मेरा दिन कैसा है दिखाओ",
  ])("%s", (s) => {
    const a = myDayAsk(s);
    expect(a?.overview).toBe(true); // handled as the day overview (screen + fixed words), not as the medicine schedule
  });
  it.each(["what medicines do I have today", "ఈ రోజు నా మందులు ఏవి", "aaj meri dawai kaun si hai"])("medicine questions stay medicine questions: %s", (s) => {
    expect(myDayAsk(s)?.overview ?? false).toBe(false);
  });
  it("being told the day is still spoken, not just shown", () => expect(myDayAsk("tell me my day")?.overview).toBe(false));
  it("the screen command still works for short forms", () => expect(detectAppControl("నా రోజు ఎలా ఉందో చూపించు")).toEqual({ kind: "navigate", to: "day" }));
});

describe("spoken speed requests in Telugu, Tenglish, Hindi and English", () => {
  it.each([
    ["కొంచెం నెమ్మదిగా మాట్లాడు", "slow"], ["konchem nemmadiga matladu", "slow"], ["थोड़ा धीरे बोलो", "slow"], ["speak a little slower", "slow"],
    ["ఫాస్ట్ ఫాస్టుగా మాట్లాడు", "fast"], ["కొంచెం స్పీడ్ గా మాట్లాడు", "fast"], ["jaldi jaldi matladu", "fast"], ["तेज़ बोलो", "fast"], ["speak faster", "fast"],
    ["మామూలుగా మాట్లాడు", "normal"], ["మామూలు వేగంతో మాట్లాడు", "normal"], ["normal ga matladu", "normal"], ["speak at normal speed", "normal"], ["सामान्य गति से बोलो", "normal"],
  ])("%s -> %s", (s, pace) => expect(settingsAsk(s)?.pace).toBe(pace));
  it("an ordinary sentence is not a speed request", () => expect(settingsAsk("నేను ఫాస్ట్ ఫుడ్ తిన్నాను")).toBeNull());
});

describe("the pace really reaches the voice engine", () => {
  const sent = async (pace?: number) => {
    let body: Record<string, unknown> = {};
    const f = (async (_u: unknown, init: { body: string }) => ((body = JSON.parse(init.body)), new Response(new Uint8Array([1])))) as unknown as typeof fetch;
    await createSarvamTts({ apiKey: "k", fetch: f, profiles: { "te-IN:female": { model: "bulbul:v3", speaker: "roopa" } } }).stream!("నమస్కారం", "te-IN", { voice: "female", pace });
    return body;
  };
  it("slow and fast change the request; normal sends no override", async () => {
    expect((await sent(0.8)).pace).toBe(0.8);
    expect((await sent(1.2)).pace).toBe(1.2);
    expect((await sent(undefined)).pace).toBeUndefined();
    expect((await sent(0.8)).speaker).toBe("roopa");
  });
});

describe("natural Telugu: no stuck-on politeness", () => {
  it("drops a sentence-final గారూ but keeps అమ్మగారి", () => expect(naturalTelugu("మీ అమ్మగారి పేరు నాకు తెలియదు గారూ.")).toBe("మీ అమ్మగారి పేరు నాకు తెలియదు."));
  it("keeps only the first stand-alone అండి of a reply", () => {
    const out = naturalTelugu("సరే అండి. మీరు టిఫిన్ తిన్నారా అండి? నేను ఇక్కడే ఉన్నాను అండి.");
    expect(out.match(/\sఅండి/g)?.length).toBe(1);
  });
  it("leaves attached forms and other languages alone", () => {
    expect(naturalTelugu("నాకు ఇంకా తెలియదండి.")).toBe("నాకు ఇంకా తెలియదండి.");
    expect(naturalTelugu("Sure, tell me more.")).toBe("Sure, tell me more.");
  });
});

describe("the prompt", () => {
  const base = { elderName: "Hemanth", language: "te-IN" as const, firstTurn: false };
  it("does not tell the model to put గారు after every name, and bans a stuck గారూ", () => {
    const p = buildSystemPrompt(base);
    expect(p).not.toMatch(/with గారు after their name/);
    expect(p).toMatch(/never end a sentence with గారూ/i);
  });
  it("gives the model what was said earlier in this conversation, so it can answer 'do you remember my name'", () => {
    const p = buildSystemPrompt({ ...base, earlierSaid: ["నా పేరు హేమంత్", "నా కూతురు పేరు పద్మ"] });
    expect(p).toContain("నా పేరు హేమంత్");
    expect(p).toMatch(/said earlier in this conversation/i);
    expect(p).toMatch(/never invent/i);
  });
  it("gives the stored name only when they ask whether it is remembered, never as a standing habit", () => {
    expect(buildSystemPrompt(base)).not.toContain("Hemanth");
    const p = buildSystemPrompt({ ...base, recallName: true });
    expect(p).toMatch(/if they ask whether you remember their name.*Hemanth/is);
    expect(p).toMatch(/Do not address them by name in this reply/);
  });
  it("is honest about what it cannot do: no singing, no current releases", () => {
    const p = buildSystemPrompt(base);
    expect(p).toMatch(/cannot sing|can't sing|not sing/i);
    expect(p).toMatch(/new (film|movie)/i);
  });
});

describe("do you remember my name", () => {
  it.each(["నా పేరు గుర్తుందా?", "do you remember my name", "mera naam yaad hai?", "naa peru gurtunda"])("%s", async (s) => {
    const { ASKS_NAME } = await import("@/server/voice/turn");
    expect(ASKS_NAME.test(s)).toBe(true);
  });
});
