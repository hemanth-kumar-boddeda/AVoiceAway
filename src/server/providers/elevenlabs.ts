import { languageFromScript, type VoiceLanguage } from "@/server/voice/language";
import { renderForSpeech } from "@/server/voice/speech";
import { providerFetch } from "./http";
import { ProviderError, type CallOptions, type TtsProvider } from "./types";

// Verified against elevenlabs.io/docs on 2026-11-28 and by live calls (docs/phase-reports/elevenlabs-results.json).
const BASE_URL = "https://api.elevenlabs.io";
// AVoiceAway's single voice: the premade "Alice", chosen by the owner after a blind listening test. Provisional.
export const ELEVEN_DEFAULT_VOICE_ID = "Xb7hH8MSUJpSbSDYk0k2";
// The male voice the elder can choose: the premade "Brian" (premade voices work on every plan and need no voice-library access). Provisional.
export const ELEVEN_DEFAULT_MALE_VOICE_ID = "nPczCjzI2devNBz1zQrb";
export const ELEVEN_DEFAULT_MODEL = "eleven_v3_conversational";
const MAX_CHARS = 2500;

/** Credits per character as measured from the `character-cost` header: 0.5 for the conversational and turbo models, 1 otherwise. */
export const creditsPerChar = (model: string) => (/conversational|turbo|flash/.test(model) ? 0.5 : 1);

export const VOICE_RESTING = "AVoiceAway's voice is resting for now, so you can read my reply instead. If this is an emergency, press the red Call 112 button.";

type Options = {
  apiKey: string;
  voiceId?: string;
  maleVoiceId?: string;
  model?: string;
  /** 0.7 to 1.2. Below 1 is slower, which is easier for an older listener. */
  speed?: number;
  fetch?: typeof fetch;
  baseUrl?: string;
  timeoutMs?: number;
  /** Reserves credits before a request. Returning false means the budget is used up: nothing is sent. */
  charge?: (credits: number) => Promise<boolean>;
};

export function createElevenLabsTts({ apiKey, voiceId = ELEVEN_DEFAULT_VOICE_ID, maleVoiceId = ELEVEN_DEFAULT_MALE_VOICE_ID, model = ELEVEN_DEFAULT_MODEL, speed, fetch: f = fetch, baseUrl = BASE_URL, timeoutMs = 30_000, charge }: Options): TtsProvider {
  async function request(text: string, languageCode: string, opts: CallOptions | undefined, path: string) {
    const { emotion, signal } = opts ?? {};
    const voice = opts?.voice === "male" ? maleVoiceId : voiceId;
    const language: VoiceLanguage = languageFromScript(text) ?? (languageCode === "te-IN" || languageCode === "hi-IN" ? languageCode : "en-IN");
    const spoken = renderForSpeech(text, emotion, language);
    if (!spoken.trim()) throw new ProviderError("elevenlabs", "rejected", "Nothing to speak.");
    if (spoken.length > MAX_CHARS) throw new ProviderError("elevenlabs", "rejected", `Reply is longer than ${MAX_CHARS} characters.`);
    if (charge && !(await charge(Math.ceil(spoken.length * creditsPerChar(model))))) throw new ProviderError("elevenlabs", "unavailable", VOICE_RESTING);
    const send = () =>
      providerFetch(
        "elevenlabs",
        f,
        `${baseUrl}/v1/text-to-speech/${encodeURIComponent(voice)}${path}?output_format=mp3_44100_64`,
        {
          method: "POST",
          headers: { "xi-api-key": apiKey, "content-type": "application/json" },
          body: JSON.stringify({ text: spoken, model_id: model, ...(typeof speed === "number" ? { voice_settings: { speed } } : {}) }),
        },
        { signal, timeoutMs },
      );
    // One quick retry for a passing network or server hiccup. Credits were reserved once above, so a retry costs nothing extra.
    // A refused request (bad key, bad voice) and a cancelled one are not retried.
    try {
      return await send();
    } catch (err) {
      if (!(err instanceof ProviderError) || (err.kind !== "unavailable" && err.kind !== "timeout") || signal?.aborted) throw err;
      await new Promise((r) => setTimeout(r, 400));
      return send();
    }
  }
  return {
    async stream(text, languageCode, opts) {
      const res = await request(text, languageCode, opts, "/stream");
      if (!res.body) throw new ProviderError("elevenlabs", "unavailable", "ElevenLabs returned no audio.");
      return { body: res.body, contentType: res.headers.get("content-type") ?? "audio/mpeg" };
    },
    async speak(text, languageCode, opts) {
      const res = await request(text, languageCode, opts, "");
      const audio = new Uint8Array(await res.arrayBuffer());
      if (audio.length === 0) throw new ProviderError("elevenlabs", "unavailable", "ElevenLabs returned no audio.");
      return { audio, contentType: res.headers.get("content-type") ?? "audio/mpeg" };
    },
  };
}
