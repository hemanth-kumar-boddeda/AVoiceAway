import { describe, expect, it } from "vitest";
import { createSarvamStt, createSarvamTts } from "@/server/providers/sarvam";
import { ProviderError } from "@/server/providers/types";
import { encodeWav16kMono } from "@/lib/wav";

const WAV = encodeWav16kMono(new Float32Array(1600), 16_000);

type Call = { url: string; init: RequestInit };
function fakeFetch(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(url), init: init ?? {} };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return { f, calls };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("Sarvam speech-to-text", () => {
  it("posts multipart audio to /speech-to-text with the documented fields and auth header", async () => {
    const { f, calls } = fakeFetch(() => json({ transcript: "నేను బీపీ టాబ్లెట్ వేసుకున్నా", language_code: "te-IN", language_probability: 0.93 }));
    const stt = createSarvamStt({ apiKey: "test-key", fetch: f });
    const out = await stt.transcribe(WAV);

    expect(out).toEqual({ text: "నేను బీపీ టాబ్లెట్ వేసుకున్నా", languageCode: "te-IN", languageProbability: 0.93 });
    expect(calls[0].url).toBe("https://api.sarvam.ai/speech-to-text");
    expect(calls[0].init.method).toBe("POST");
    expect((calls[0].init.headers as Record<string, string>)["api-subscription-key"]).toBe("test-key");
    const form = calls[0].init.body as FormData;
    expect(form.get("model")).toBe("saaras:v4");
    expect(form.get("language_code")).toBe("unknown");
    expect(form.get("mode")).toBe("transcribe");
    expect((form.get("file") as File).type).toBe("audio/wav");
  });

  it("maps a missing language to null and an empty transcript to empty text", async () => {
    const { f } = fakeFetch(() => json({ transcript: "", language_code: null }));
    expect(await createSarvamStt({ apiKey: "k", fetch: f }).transcribe(WAV)).toEqual({ text: "", languageCode: null, languageProbability: null });
  });

  it.each([
    [401, "rejected"],
    [403, "rejected"],
    [400, "rejected"],
    [429, "unavailable"],
    [503, "unavailable"],
  ])("maps HTTP %i to a %s ProviderError that never contains the key", async (status, kind) => {
    const { f } = fakeFetch(() => json({ error: { message: "nope" } }, status));
    const err = await createSarvamStt({ apiKey: "secret-key-123", fetch: f }).transcribe(WAV).catch((e) => e);
    expect(err).toBeInstanceOf(ProviderError);
    expect(err).toMatchObject({ provider: "sarvam", kind });
    expect(String(err.message)).not.toContain("secret-key-123");
  });

  it("maps a network failure to unavailable", async () => {
    const { f } = fakeFetch(() => {
      throw new TypeError("fetch failed");
    });
    await expect(createSarvamStt({ apiKey: "k", fetch: f }).transcribe(WAV)).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("stops when the caller aborts", async () => {
    const ctrl = new AbortController();
    const { f } = fakeFetch(
      (call) =>
        new Promise((_, reject) => {
          (call.init.signal as AbortSignal).addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const pending = createSarvamStt({ apiKey: "k", fetch: f }).transcribe(WAV, { signal: ctrl.signal });
    ctrl.abort();
    await expect(pending).rejects.toMatchObject({ kind: "aborted" });
  });
});

describe("Sarvam text-to-speech", () => {
  it("posts JSON to /text-to-speech and decodes the base64 WAV", async () => {
    const audio = Buffer.from("RIFFfakewav");
    const { f, calls } = fakeFetch(() => json({ request_id: "r1", audios: [audio.toString("base64")] }));
    const tts = createSarvamTts({ apiKey: "test-key", fetch: f, speaker: "shubh" });
    const out = await tts.speak("నమస్తే", "te-IN");

    expect(Buffer.from(out.audio).equals(audio)).toBe(true);
    expect(out.contentType).toBe("audio/wav");
    expect(calls[0].url).toBe("https://api.sarvam.ai/text-to-speech");
    expect((calls[0].init.headers as Record<string, string>)["api-subscription-key"]).toBe("test-key");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      text: "నమస్తే",
      language_code: "te-IN",
      model: "bulbul:v3",
      speaker: "shubh",
      output_audio_codec: "wav",
    });
  });

  it("refuses text over the documented 2,500 character limit without calling the API", async () => {
    const { f, calls } = fakeFetch(() => json({ audios: [] }));
    await expect(createSarvamTts({ apiKey: "k", fetch: f }).speak("a".repeat(2501), "en-IN")).rejects.toMatchObject({ kind: "rejected" });
    expect(calls).toHaveLength(0);
  });

  it("treats a response without audio as unavailable", async () => {
    const { f } = fakeFetch(() => json({ audios: [] }));
    await expect(createSarvamTts({ apiKey: "k", fetch: f }).speak("hello", "en-IN")).rejects.toMatchObject({ kind: "unavailable" });
  });
});
