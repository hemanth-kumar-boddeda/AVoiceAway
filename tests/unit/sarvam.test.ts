import { describe, expect, it } from "vitest";
import { createSarvamStt, createSarvamTts, parseTtsProfiles } from "@/server/providers/sarvam";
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

describe("Sarvam voice choice (woman or man)", () => {
  const ok = () => new Response(JSON.stringify({ audios: [Buffer.from("x").toString("base64")] }), { status: 200, headers: { "content-type": "application/json" } });
  const opts = { apiKey: "k", model: "bulbul:v4-flash", speaker: "aparna_en_companion", speakers: { "te-IN": "kavitha_te_conversation" }, maleSpeakers: { "te-IN": "tarun_te_narration" } };
  it("uses the man's speaker for the language when chosen, and falls back for a language without one", async () => {
    const { f, calls } = fakeFetch(ok);
    const tts = createSarvamTts({ ...opts, fetch: f });
    await tts.speak("hi", "te-IN", { voice: "male" });
    await tts.speak("hi", "te-IN", { voice: "female" });
    await tts.speak("hi", "te-IN");
    await tts.speak("hi", "en-IN", { voice: "male" });
    expect(calls.map((c) => JSON.parse(String(c.init.body)).speaker)).toEqual(["tarun_te_narration", "kavitha_te_conversation", "kavitha_te_conversation", "aparna_en_companion"]);
  });
});

describe("Sarvam per-language, per-voice model profiles", () => {
  const ok = () => new Response(JSON.stringify({ audios: [Buffer.from("x").toString("base64")] }), { status: 200, headers: { "content-type": "application/json" } });
  const profiles = parseTtsProfiles("te-IN:female=bulbul:v4-flash/kavitha_te_conversation; te-IN:male=bulbul:v3/shubh; hi-IN:female=bulbul:v4-flash/ritu_hi_conversation; bad; x:y=z");
  it("parses well-formed entries and ignores the rest", () => {
    expect(Object.keys(profiles)).toEqual(["te-IN:female", "te-IN:male", "hi-IN:female"]);
    expect(profiles["te-IN:male"]).toEqual({ model: "bulbul:v3", speaker: "shubh" });
  });
  it("sends the profile's model AND speaker together, and falls back to the global setting without one", async () => {
    const { f, calls } = fakeFetch(ok);
    const tts = createSarvamTts({ apiKey: "k", fetch: f, profiles });
    await tts.speak("hi", "te-IN", { voice: "female" });
    await tts.speak("hi", "te-IN", { voice: "male" });
    await tts.speak("hi", "hi-IN");
    await tts.speak("hi", "en-IN");
    const sent = calls.map((c) => JSON.parse(String(c.init.body)));
    expect(sent.map((b) => [b.model, b.speaker])).toEqual([["bulbul:v4-flash", "kavitha_te_conversation"], ["bulbul:v3", "shubh"], ["bulbul:v4-flash", "ritu_hi_conversation"], ["bulbul:v3", "ritu"]]);
  });
});

describe("Sarvam text-to-speech streaming", () => {
  const chunked = (parts: string[], status = 200) =>
    new Response(new ReadableStream({ start(c) { parts.forEach((t) => c.enqueue(new TextEncoder().encode(t))); c.close(); } }), { status, headers: { "content-type": "audio/mpeg" } });

  it("posts to /text-to-speech/stream asking for mp3 and returns the raw audio stream", async () => {
    const { f, calls } = fakeFetch(() => chunked(["ab", "cd"]));
    const out = await createSarvamTts({ apiKey: "test-key", fetch: f }).stream!("నమస్తే", "te-IN");
    expect(out.contentType).toBe("audio/mpeg");
    expect(calls[0].url).toBe("https://api.sarvam.ai/text-to-speech/stream");
    expect((calls[0].init.headers as Record<string, string>)["api-subscription-key"]).toBe("test-key");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ text: "నమస్తే", language_code: "te-IN", model: "bulbul:v3", speaker: "ritu", output_audio_codec: "mp3", speech_sample_rate: 22050, enable_preprocessing: true });
    const bytes = new TextDecoder().decode(new Uint8Array(await new Response(out.body).arrayBuffer()));
    expect(bytes).toBe("abcd");
  });

  it("fails BEFORE returning a stream when Sarvam rejects the request, so the caller can still send a clean error", async () => {
    const { f } = fakeFetch(() => new Response(JSON.stringify({ error: "bad speaker" }), { status: 400 }));
    await expect(createSarvamTts({ apiKey: "secret-key-123", fetch: f }).stream!("hello", "en-IN")).rejects.toMatchObject({ provider: "sarvam", kind: "rejected" });
  });

  it("refuses text over the 3,500 character streaming limit without calling the API", async () => {
    const { f, calls } = fakeFetch(() => chunked(["x"]));
    await expect(createSarvamTts({ apiKey: "k", fetch: f }).stream!("a".repeat(3501), "en-IN")).rejects.toMatchObject({ kind: "rejected" });
    expect(calls).toHaveLength(0);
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
      enable_preprocessing: true,
    });
  });

  it("uses Ritu on bulbul:v3 by default (the owner's chosen baseline voice)", async () => {
    const { f, calls } = fakeFetch(() => json({ audios: [Buffer.from("x").toString("base64")] }));
    await createSarvamTts({ apiKey: "k", fetch: f }).speak("hello", "en-IN");
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ model: "bulbul:v3", speaker: "ritu" });
  });

  it("can use another model and per-language voices, plus optional pace and temperature, without touching the v3 default", async () => {
    const { f, calls } = fakeFetch(() => json({ audios: [Buffer.from("x").toString("base64")] }));
    const tts = createSarvamTts({ apiKey: "k", fetch: f, model: "bulbul:v4-flash", speaker: "ritu_hi_conversation", speakers: { "te-IN": "kavitha_te_conversation" }, pace: 0.9, temperature: 0.5 });
    await tts.speak("నమస్తే", "te-IN");
    await tts.speak("नमस्ते", "hi-IN");
    const [te, hi] = calls.map((c) => JSON.parse(String(c.init.body)));
    expect(te).toMatchObject({ model: "bulbul:v4-flash", speaker: "kavitha_te_conversation", pace: 0.9, temperature: 0.5 });
    expect(hi).toMatchObject({ model: "bulbul:v4-flash", speaker: "ritu_hi_conversation" });
  });

  it("omits pace and temperature unless they are set", async () => {
    const { f, calls } = fakeFetch(() => json({ audios: [Buffer.from("x").toString("base64")] }));
    await createSarvamTts({ apiKey: "k", fetch: f }).speak("hello", "en-IN");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body).not.toHaveProperty("pace");
    expect(body).not.toHaveProperty("temperature");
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

describe("speech-to-text language hint", () => {
  it("sends the chosen language, and asks for detection without one", async () => {
    const sent: unknown[] = [];
    const f = (async (_u: unknown, init: { body: FormData }) => (sent.push(init.body.get("language_code")), new Response(JSON.stringify({ transcript: "x" })))) as unknown as typeof fetch;
    const stt = createSarvamStt({ apiKey: "k", fetch: f });
    await stt.transcribe(new Uint8Array(50), { language: "te-IN" });
    await stt.transcribe(new Uint8Array(50));
    expect(sent).toEqual(["te-IN", "unknown"]);
  });
});
