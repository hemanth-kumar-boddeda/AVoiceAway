import { describe, expect, it } from "vitest";
import { createElevenLabsTts, ELEVEN_DEFAULT_VOICE_ID } from "@/server/providers/elevenlabs";

type Call = { url: string };
function fakeFetch(respond: () => Response) {
  const calls: Call[] = [];
  const f = (async (url: string | URL | Request) => {
    calls.push({ url: String(url) });
    return respond();
  }) as typeof fetch;
  return { f, calls };
}
const audio = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg" } });
const voiceOf = (c: Call) => c.url.split("/text-to-speech/")[1].split("/")[0].split("?")[0];

describe("ElevenLabs TTS: the elder's choice of voice, and a passing failure", () => {
  it("uses the male voice only when it was chosen", async () => {
    const { f, calls } = fakeFetch(audio);
    const tts = createElevenLabsTts({ apiKey: "k", fetch: f, maleVoiceId: "MALE" });
    await tts.speak("అవునా", "te-IN", { voice: "male" });
    await tts.speak("అవునా", "te-IN", { voice: "female" });
    await tts.speak("అవునా", "te-IN");
    expect(calls.map(voiceOf)).toEqual(["MALE", ELEVEN_DEFAULT_VOICE_ID, ELEVEN_DEFAULT_VOICE_ID]);
  });

  it("retries once after a server error and reserves credits only once", async () => {
    let n = 0;
    const { f, calls } = fakeFetch(() => (++n === 1 ? new Response("", { status: 503 }) : audio()));
    const charged: number[] = [];
    const tts = createElevenLabsTts({ apiKey: "k", fetch: f, charge: async (c) => (charged.push(c), true) });
    await expect(tts.speak("అవునా", "te-IN")).resolves.toMatchObject({ contentType: "audio/mpeg" });
    expect(calls).toHaveLength(2);
    expect(charged).toHaveLength(1);
  });

  it("does not retry a refused request, and gives up after the second failure", async () => {
    const refused = fakeFetch(() => new Response("", { status: 401 }));
    await expect(createElevenLabsTts({ apiKey: "k", fetch: refused.f }).speak("x", "en-IN")).rejects.toMatchObject({ kind: "rejected" });
    expect(refused.calls).toHaveLength(1);
    const down = fakeFetch(() => new Response("", { status: 503 }));
    await expect(createElevenLabsTts({ apiKey: "k", fetch: down.f }).speak("x", "en-IN")).rejects.toMatchObject({ kind: "unavailable" });
    expect(down.calls).toHaveLength(2);
  });

  it("does not spend a retry when the credit guard says the voice is resting", async () => {
    const { f, calls } = fakeFetch(audio);
    const tts = createElevenLabsTts({ apiKey: "k", fetch: f, charge: async () => false });
    await expect(tts.speak("x", "en-IN")).rejects.toMatchObject({ kind: "unavailable" });
    expect(calls).toHaveLength(0);
  });
});
