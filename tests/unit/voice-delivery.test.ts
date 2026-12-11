import { describe, expect, it } from "vitest";
import { createSarvamTts } from "@/server/providers/sarvam";
import { buildSystemPrompt } from "@/server/voice/prompt";

describe("the emergency number through Sarvam", () => {
  it.each([
    ["te-IN", "112 బటన్ నొక్కండి", "ఒకటి ఒకటి రెండు బటన్ నొక్కండి"],
    ["hi-IN", "बटन 112 दबाइए", "बटन एक एक दो दबाइए"],
    ["en-IN", "press Call 112 now", "press Call one one two now"],
  ])("is sent as separate words in %s, streamed or whole", async (lang, text, spoken) => {
    const sent: string[] = [];
    const f = (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)).text);
      return new Response(JSON.stringify({ audios: ["AAAA"] }), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const tts = createSarvamTts({ apiKey: "k", fetch: f });
    await tts.speak(text, lang as "te-IN");
    await tts.stream!(text, lang as "te-IN");
    expect(sent).toEqual([spoken, spoken]);
  });
});

describe("the examples never decide how the elder is addressed", () => {
  const base = { elderName: "Lakshmi", language: "te-IN" as const };
  it("says so plainly when the elder did not choose అమ్మా or నాన్నగారు", () => {
    expect(buildSystemPrompt(base)).toMatch(/leave those words out/);
    expect(buildSystemPrompt({ ...base, persona: { address: "amma" } })).not.toMatch(/leave those words out/);
  });
});
