import { describe, expect, it } from "vitest";
import { createElevenLabsTts, creditsPerChar, ELEVEN_DEFAULT_VOICE_ID, VOICE_RESTING } from "@/server/providers/elevenlabs";
import { selectTts } from "@/server/providers";
import { ProviderError } from "@/server/providers/types";

type Call = { url: string; init: RequestInit };
function fakeFetch(respond: (c: Call) => Response) {
  const calls: Call[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const c = { url: String(url), init: init ?? {} };
    calls.push(c);
    return respond(c);
  }) as typeof fetch;
  return { f, calls };
}
const audio = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg" } });
const body = (c: Call) => JSON.parse(String(c.init.body));

describe("ElevenLabs TTS", () => {
  it("streams from /stream with the key header, the fixed voice, the model and the slower speed", async () => {
    const { f, calls } = fakeFetch(audio);
    const tts = createElevenLabsTts({ apiKey: "k", fetch: f, speed: 0.9 });
    const out = await tts.stream!("అవునా?", "te-IN", { emotion: "warm" });
    expect(out.contentType).toBe("audio/mpeg");
    expect(calls[0].url).toBe(`https://api.elevenlabs.io/v1/text-to-speech/${ELEVEN_DEFAULT_VOICE_ID}/stream?output_format=mp3_44100_64`);
    expect((calls[0].init.headers as Record<string, string>)["xi-api-key"]).toBe("k");
    expect(body(calls[0])).toEqual({ text: "అవునా?", model_id: "eleven_v3_conversational", voice_settings: { speed: 0.9 } });
  });
  it("sends the emotion only as a tested tag, and 112 as words", async () => {
    const { f, calls } = fakeFetch(audio);
    const tts = createElevenLabsTts({ apiKey: "k", fetch: f });
    await tts.stream!("అయ్యో, నేను ఇక్కడే ఉన్నాను. 112 నొక్కండి [sighs]", "te-IN", { emotion: "soft" });
    expect(body(calls[0]).text).toBe("[softly] అయ్యో, నేను ఇక్కడే ఉన్నాను. ఒకటి ఒకటి రెండు నొక్కండి");
  });
  it("the same voice id is used whatever the language or emotion", async () => {
    const { f, calls } = fakeFetch(audio);
    const tts = createElevenLabsTts({ apiKey: "k", fetch: f });
    for (const [t, l] of [["हाँ जी", "hi-IN"], ["Oh nice", "en-IN"], ["అవునా", "te-IN"]] as const) await tts.speak(t, l, { emotion: "amused" });
    expect(new Set(calls.map((c) => c.url.split("/text-to-speech/")[1].split("?")[0]))).toEqual(new Set([ELEVEN_DEFAULT_VOICE_ID]));
  });
  it("reserves credits first, and sends nothing once the budget is used up", async () => {
    const { f, calls } = fakeFetch(audio);
    const reserved: number[] = [];
    let allowed = true;
    const tts = createElevenLabsTts({ apiKey: "k", fetch: f, charge: async (n) => { reserved.push(n); return allowed; } });
    await tts.speak("ten chars!", "en-IN");
    expect(reserved).toEqual([5]); // 10 characters at 0.5 credit
    allowed = false;
    await expect(tts.speak("hello", "en-IN")).rejects.toMatchObject({ provider: "elevenlabs", kind: "unavailable", message: VOICE_RESTING });
    expect(calls).toHaveLength(1);
  });
  it("maps rejected keys and outages to ProviderError without leaking the key or body", async () => {
    for (const [status, kind] of [[401, "rejected"], [503, "unavailable"], [429, "unavailable"]] as const) {
      const { f } = fakeFetch(() => new Response("secret-key echoed", { status }));
      const err = await createElevenLabsTts({ apiKey: "secret-key", fetch: f }).speak("hi", "en-IN").catch((e) => e);
      expect(err).toBeInstanceOf(ProviderError);
      expect(err.kind).toBe(kind);
      expect(err.message).not.toContain("secret-key");
    }
  });
  it("credits: 0.5 per character for the conversational model, 1 for v3", () => {
    expect(creditsPerChar("eleven_v3_conversational")).toBe(0.5);
    expect(creditsPerChar("eleven_v3")).toBe(1);
  });
});

describe("selectTts", () => {
  it("prefers ElevenLabs when its key is set, else Sarvam, and never mixes them silently", () => {
    expect(selectTts({ ELEVENLABS_API_KEY: "a", SARVAM_API_KEY: "b" }).provider).toBe("elevenlabs");
    expect(selectTts({ SARVAM_API_KEY: "b" }).provider).toBe("sarvam");
    expect(selectTts({}).provider).toBeNull();
    expect(selectTts({ TTS_PROVIDER: "elevenlabs", SARVAM_API_KEY: "b" })).toEqual({ provider: null, problem: "ELEVENLABS_API_KEY not set" });
    expect(selectTts({ TTS_PROVIDER: "x", SARVAM_API_KEY: "b" }).provider).toBeNull();
  });
});
