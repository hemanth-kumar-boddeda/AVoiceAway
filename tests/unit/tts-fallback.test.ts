import { describe, expect, it } from "vitest";
import { withTtsFallback } from "@/server/providers";
import { ProviderError, type TtsProvider } from "@/server/providers/types";

const audio = (tag: string) => ({ audio: new TextEncoder().encode(tag), contentType: "audio/wav" });
const stream = (tag: string) => ({ body: new Blob([tag]).stream(), contentType: "audio/mpeg" });
const failing = (kind: ProviderError["kind"]): TtsProvider => ({
  speak: async () => { throw new ProviderError("elevenlabs", kind, "resting"); },
  stream: async () => { throw new ProviderError("elevenlabs", kind, "resting"); },
});
const working = (tag: string): TtsProvider => ({ speak: async () => audio(tag), stream: async () => stream(tag) });
const text = async (b: ReadableStream<Uint8Array>) => new Response(b).text();

// Behaviour under test: a reply is never silent while a working voice exists, and nothing pretends audio played.
describe("voice engine fallback", () => {
  it("speaks with the second engine when the first refuses (credit guard) or is unavailable", async () => {
    for (const kind of ["unavailable", "rejected", "timeout"] as const) {
      const tts = withTtsFallback(failing(kind), working("sarvam"));
      expect(new TextDecoder().decode((await tts.speak("నమస్తే", "te-IN")).audio)).toBe("sarvam");
      expect(await text((await tts.stream!("నమస్తే", "te-IN")).body)).toBe("sarvam");
    }
  });
  it("keeps the first engine when it works", async () => {
    const tts = withTtsFallback(working("eleven"), working("sarvam"));
    expect(await text((await tts.stream!("hi", "en-IN")).body)).toBe("eleven");
  });
  it("does not fall back when the listener cancelled, and reports a real error when both engines fail", async () => {
    await expect(withTtsFallback(failing("aborted"), working("sarvam")).speak("x", "te-IN")).rejects.toMatchObject({ kind: "aborted" });
    await expect(withTtsFallback(failing("unavailable"), failing("unavailable")).stream!("x", "te-IN")).rejects.toBeInstanceOf(ProviderError);
  });
});
