import { providerFetch } from "./http";
import { ProviderError, type SttProvider, type TtsProvider } from "./types";

// Verified against docs.sarvam.ai on 2026-11-27 (see docs/phase-reports/phase-2.md).
const BASE_URL = "https://api.sarvam.ai";
const STT_MODEL = "saaras:v4";
const TTS_MODEL = "bulbul:v3";
const TTS_MAX_CHARS = 2500;

type Options = { apiKey: string; fetch?: typeof fetch; baseUrl?: string; timeoutMs?: number };

export function createSarvamStt({ apiKey, fetch: f = fetch, baseUrl = BASE_URL, timeoutMs = 20_000 }: Options): SttProvider {
  return {
    async transcribe(wav, opts) {
      const form = new FormData();
      form.append("file", new Blob([wav as BlobPart], { type: "audio/wav" }), "speech.wav");
      form.append("model", STT_MODEL);
      // "unknown" asks Sarvam to detect te-IN / hi-IN / en-IN, which is what lets one microphone serve all three.
      form.append("language_code", "unknown");
      form.append("mode", "transcribe");
      const res = await providerFetch("sarvam", f, `${baseUrl}/speech-to-text`, { method: "POST", headers: { "api-subscription-key": apiKey }, body: form }, { signal: opts?.signal, timeoutMs });
      const body = (await res.json().catch(() => null)) as { transcript?: string; language_code?: string | null; language_probability?: number | null } | null;
      if (!body || typeof body.transcript !== "string") throw new ProviderError("sarvam", "unavailable", "Sarvam returned an unreadable answer.");
      return { text: body.transcript, languageCode: body.language_code ?? null, languageProbability: body.language_probability ?? null };
    },
  };
}

export function createSarvamTts({ apiKey, fetch: f = fetch, baseUrl = BASE_URL, timeoutMs = 20_000, speaker = "shubh" }: Options & { speaker?: string }): TtsProvider {
  return {
    async speak(text, languageCode, opts) {
      if (text.length > TTS_MAX_CHARS) throw new ProviderError("sarvam", "rejected", `Reply is longer than ${TTS_MAX_CHARS} characters.`);
      const res = await providerFetch(
        "sarvam",
        f,
        `${baseUrl}/text-to-speech`,
        {
          method: "POST",
          headers: { "api-subscription-key": apiKey, "content-type": "application/json" },
          body: JSON.stringify({ text, language_code: languageCode, model: TTS_MODEL, speaker, output_audio_codec: "wav" }),
        },
        { signal: opts?.signal, timeoutMs },
      );
      const body = (await res.json().catch(() => null)) as { audios?: unknown } | null;
      const first = Array.isArray(body?.audios) ? body.audios[0] : null;
      if (typeof first !== "string" || first.length === 0) throw new ProviderError("sarvam", "unavailable", "Sarvam returned no audio.");
      return { audio: new Uint8Array(Buffer.from(first, "base64")), contentType: "audio/wav" };
    },
  };
}
