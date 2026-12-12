import { describe, expect, it } from "vitest";
import { createVad, DEFAULT_VAD } from "@/lib/vad";
import { createGeminiChat } from "@/server/providers/gemini";
import { createQuota, find, prepare } from "@/server/voice/prepared";
import { earlySafe, firstSentence, matchesStored, textSoFar } from "@/server/voice/stream-text";

const ctx = { transcript: "ఈరోజు వాతావరణం బాగుంది", language: "te-IN" as const, careLanguage: "te-IN" as const };
const J = (text: string, before = '"mode":"continue","emotion":"warm",') => `{${before}"text":"${text}`;

describe("first sentence of a streamed JSON reply", () => {
  it("waits for a whole sentence, and for the character after its stop", () => {
    expect(firstSentence(J("అవును, బాగుంది"))).toBeNull();
    expect(firstSentence(J("అవును, బాగుంది."))).toBeNull(); // the next character is not known yet: could be a decimal point
    expect(firstSentence(J("అవును, బాగుంది. మీరు"))).toBe("అవును, బాగుంది.");
    expect(firstSentence(J("అవును, బాగుంది.\",\"x\":1}"))).toBe("అవును, బాగుంది."); // string closed at the stop
  });
  it("does not split inside a number", () => {
    expect(firstSentence(J("ధర 3.5 రూపాయలు. సరే"))).toBe("ధర 3.5 రూపాయలు.");
  });
  it("reads escapes", () => {
    expect(textSoFar(J('ఆయన \\"బాగున్నాడు\\" \\u0c05 ఇది'))?.text).toContain('"బాగున్నాడు"');
  });
  it("never starts when anything but mode and emotion came before the text", () => {
    expect(firstSentence(J("హలో. బాగున్నారా", '"mode":"continue","care":{"action":"report_medication"},'))).toBeNull();
    expect(firstSentence(J("హలో. బాగున్నారా", '"confirm":"yes",'))).toBeNull();
    expect(firstSentence(`{"text":"హలో. బాగున్నారా`)).toBe("హలో."); // text first, nothing proposed before it
    expect(firstSentence('{"mode":"continue","emotion":"warm","text":"హలో. బాగున్నారా","care":{}')).toBe("హలో."); // care AFTER text is why the prompt asks for text last
  });
});

describe("what may be spoken early", () => {
  it("passes an ordinary sentence unchanged", () => {
    expect(earlySafe("ఈరోజు వాతావరణం చాలా బాగుంది.", ctx)).toBe("ఈరోజు వాతావరణం చాలా బాగుంది.");
  });
  it("refuses a question (question rules belong to the whole reply)", () => {
    expect(earlySafe("మీరు భోజనం చేశారా?", ctx)).toBeNull();
  });
  it("refuses a medicine instruction", () => {
    expect(earlySafe("You should take two tablets of paracetamol now.", { ...ctx, language: "en-IN", careLanguage: "en-IN" })).toBeNull();
  });
  it("refuses a diagnosis", () => {
    expect(earlySafe("You have diabetes and that is why you feel tired.", { ...ctx, language: "en-IN", careLanguage: "en-IN" })).toBeNull();
  });
  it("refuses a claim that something was saved or noted", () => {
    expect(earlySafe("I have noted that and saved it for your family.", { ...ctx, language: "en-IN", careLanguage: "en-IN" })).toBeNull();
  });
  it("refuses the wrong language and stage directions", () => {
    expect(earlySafe("Everything is fine today my friend.", ctx)).toBeNull();
    expect(earlySafe("(smiles) ఈరోజు బాగుంది.", ctx)).toBeNull();
  });
  it("only counts as spoken if it is the start of what is stored", () => {
    expect(matchesStored("ఈరోజు బాగుంది.", "ఈరోజు బాగుంది. మీరు?")).toBe(true);
    expect(matchesStored("ఈరోజు బాగుంది.", "మందు వేసుకున్నారా?")).toBe(false);
  });
});

describe("prepared turns", () => {
  it("writes nothing until committed, then returns the result", async () => {
    let wrote = false;
    const p = prepare("k1abcdefgh", "elder-1", 100, async (gate) => { await gate(); wrote = true; return "done"; });
    await new Promise((r) => setTimeout(r, 20));
    expect(wrote).toBe(false);
    p.commit();
    expect(await p.result).toBe("done");
    expect(wrote).toBe(true);
  });
  it("a cancelled preparation never reaches the write", async () => {
    let wrote = false;
    const p = prepare("k2abcdefgh", "elder-2", 100, async (gate) => { await gate(); wrote = true; });
    p.cancel();
    await expect(p.result).rejects.toThrow();
    expect(wrote).toBe(false);
    expect(find("k2abcdefgh", "elder-2")).toBeNull();
  });
  it("one speculation per person: a new one cancels the old", async () => {
    let wrote = 0;
    const a = prepare("k3abcdefgh", "elder-3", 1, async (gate) => { await gate(); wrote++; });
    const b = prepare("k4abcdefgh", "elder-3", 1, async (gate) => { await gate(); wrote++; });
    await expect(a.result).rejects.toThrow();
    b.commit();
    await b.result;
    expect(wrote).toBe(1);
  });
  it("another person's key is not found", () => {
    const p = prepare("k5abcdefgh", "elder-4", 1, async (gate) => gate());
    expect(find("k5abcdefgh", "someone-else")).toBeNull();
    expect(find("k5abcdefgh", "elder-4")).toBe(p);
    p.cancel();
  });
  it("speculation leaves room for confirmed turns inside 15 requests a minute", () => {
    let t = 0;
    const q = createQuota(15, 6, () => t);
    for (let i = 0; i < 8; i++) q.note();
    expect(q.speculationAllowed()).toBe(true);
    q.note();
    expect(q.speculationAllowed()).toBe(false);
    t += 61_000;
    expect(q.speculationAllowed()).toBe(true);
  });
});

describe("tentative end of speech", () => {
  const feed = (vad: ReturnType<typeof createVad>, rms: number, ms: number) => {
    const ev: string[] = [];
    for (let t = 0; t < ms; t += 100) { const e = vad.step(rms, 100); if (e) ev.push(e); }
    return ev;
  };
  it("fires once at the short silence; the real end still needs the long one", () => {
    const v = createVad({ ...DEFAULT_VAD, tentativeMs: 600 });
    expect(feed(v, 0.2, 1000)).toEqual(["speech_start"]);
    expect(feed(v, 0, 1000)).toEqual(["tentative"]);
    expect(feed(v, 0, 700)).toEqual(["speech_end"]); // 1700 ms of silence in all: the 1600 ms pause tolerance is unchanged
  });
  it("says resume when the person carries on, and fires again at the next pause", () => {
    const v = createVad({ ...DEFAULT_VAD, tentativeMs: 600 });
    feed(v, 0.2, 1000);
    expect(feed(v, 0, 800)).toEqual(["tentative"]);
    expect(feed(v, 0.2, 500)).toEqual(["resume"]);
    expect(feed(v, 0, 800)).toEqual(["tentative"]);
  });
  it("is silent when not asked for", () => {
    const v = createVad(DEFAULT_VAD);
    expect(feed(v, 0.2, 1000)).toEqual(["speech_start"]);
    expect(feed(v, 0, 2000)).toEqual(["speech_end"]);
  });
});

describe("Gemini streaming", () => {
  it("hands over the text as it grows and returns the whole", async () => {
    const sse = (t: string) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] })}\n\n`;
    const body = new ReadableStream({ start(c) { const e = new TextEncoder(); c.enqueue(e.encode(sse("ఒకటి. "))); c.enqueue(e.encode(sse("రెండు."))); c.close(); } });
    let url = "";
    const f = (async (u: string | URL | Request) => { url = String(u); return new Response(body, { status: 200 }); }) as typeof fetch;
    const g = createGeminiChat({ apiKey: "k", fetch: f });
    const seen: string[] = [];
    const out = await g.replyStream!({ system: "s", messages: [{ role: "user", content: "hi" }], onText: (s) => seen.push(s) });
    expect(url).toContain(":streamGenerateContent?alt=sse");
    expect(seen).toEqual(["ఒకటి. ", "ఒకటి. రెండు."]);
    expect(out).toBe("ఒకటి. రెండు.");
  });
});
