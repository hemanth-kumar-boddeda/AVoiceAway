import fs from "node:fs";
import { spokenNumbers } from "@/server/voice/speech";
import type { VoiceLanguage } from "@/server/voice/language";
import { providerFetch } from "./http";
import { ProviderError, type SttProvider, type TtsProvider } from "./types";

// Verified against docs.sarvam.ai on 2026-11-27 (see docs/phase-reports/phase-2.md).
const BASE_URL = "https://api.sarvam.ai";
const STT_MODEL = "saaras:v4";
// v3 is the baseline (Ritu is the owner's chosen voice). Other models, such as bulbul:v4-flash, are experiments the
// environment can opt into; speaker names differ between models, so they are configured together.
export const DEFAULT_TTS_MODEL = "bulbul:v3";
export const DEFAULT_TTS_SPEAKER = "ritu";
// The man's voice on bulbul:v3 when no male speaker is configured (shubh is documented as male). Without it the man's voice would sound like the woman's.
export const DEFAULT_MALE_TTS_SPEAKER = "shubh";
const TTS_MAX_CHARS = 2500;
const TTS_STREAM_MAX_CHARS = 3500;

type Options = { apiKey: string; fetch?: typeof fetch; baseUrl?: string; timeoutMs?: number };

export function createSarvamStt({ apiKey, fetch: f = fetch, baseUrl = BASE_URL, timeoutMs = 20_000 }: Options): SttProvider {
  return {
    async transcribe(wav, opts) {
      const form = new FormData();
      form.append("file", new Blob([wav as BlobPart], { type: "audio/wav" }), "speech.wav");
      form.append("model", STT_MODEL);
      // The chosen language when there is one: auto-detection once wrote a Telugu sentence in Kannada script (phone test, 2026-12-08).
      // "unknown" asks Sarvam to detect. Its docs do not say how a chosen code treats mixed English: that is judged on the phone.
      form.append("language_code", opts?.language ?? "unknown");
      form.append("mode", "transcribe");
      const res = await providerFetch("sarvam", f, `${baseUrl}/speech-to-text`, { method: "POST", headers: { "api-subscription-key": apiKey }, body: form }, { signal: opts?.signal, timeoutMs });
      const body = (await res.json().catch(() => null)) as { transcript?: string; language_code?: string | null; language_probability?: number | null } | null;
      if (!body || typeof body.transcript !== "string") throw new ProviderError("sarvam", "unavailable", "Sarvam returned an unreadable answer.");
      return { text: body.transcript, languageCode: body.language_code ?? null, languageProbability: body.language_probability ?? null };
    },
  };
}

/** A model and the speaker that belongs to it (speaker names differ between bulbul models, so they travel together). */
export type TtsProfile = { model: string; speaker: string };
/** "te-IN:female=bulbul:v4-flash/kavitha_te_conversation; te-IN:male=bulbul:v3/shubh" -> { "te-IN:female": {...}, "te-IN:male": {...} }. Malformed entries are ignored. */
export function parseTtsProfiles(raw: string | undefined): Record<string, TtsProfile> {
  const out: Record<string, TtsProfile> = {};
  for (const part of (raw ?? "").split(";")) {
    const m = /^\s*([a-z]{2}-IN):(female|male)\s*=\s*([\w:.-]+)\/([\w.-]+)\s*$/.exec(part);
    if (m) out[`${m[1]}:${m[2]}`] = { model: m[3], speaker: m[4] };
  }
  return out;
}

/** Local listening-test hook: when VOICE_CHOICE_FILE names a JSON file {model,speaker,temperature?,pace?}, it picks the Telugu woman's voice on every reply (read per call, so the choice takes effect at once). */
function voiceChoice(): { model: string; speaker: string; temperature?: number; pace?: number } | null {
  const f = process.env.VOICE_CHOICE_FILE;
  if (!f) return null;
  try {
    const c = JSON.parse(fs.readFileSync(f, "utf8"));
    return typeof c.model === "string" && typeof c.speaker === "string" ? c : null;
  } catch {
    return null;
  }
}

type TtsOptions = Options & { /** Model and speaker per language and voice ("te-IN:male"); wins over model/speaker/speakers/maleSpeakers. */ profiles?: Record<string, TtsProfile>; model?: string; speaker?: string; speakers?: Record<string, string>; /** Speakers used when the elder chose the man's voice, per language. A language without one uses the default speaker. */ maleSpeakers?: Record<string, string>; pace?: number; temperature?: number };

export function createSarvamTts({ apiKey, fetch: f = fetch, baseUrl = BASE_URL, timeoutMs = 20_000, model = DEFAULT_TTS_MODEL, speaker = DEFAULT_TTS_SPEAKER, speakers = {}, maleSpeakers = {}, profiles = {}, pace, temperature }: TtsOptions): TtsProvider {
  // enable_preprocessing: Sarvam normalises numbers and English words before speaking (its guidance for "112" and Tenglish).
  const common = (text: string, languageCode: string, voice?: "female" | "male", paceFactor?: number) => {
    const pick = languageCode === "te-IN" && voice !== "male" ? voiceChoice() : null;
    return {
    // "112" as words: the digits were mispronounced in a listening test, and preprocessing is not relied on for it.
    text: spokenNumbers(text, languageCode as VoiceLanguage),
    language_code: languageCode,
    ...(pick ? { model: pick.model, speaker: pick.speaker } : profiles[`${languageCode}:${voice === "male" ? "male" : "female"}`] ?? {
    model,
    speaker: (voice === "male" ? (maleSpeakers[languageCode] ?? (model === DEFAULT_TTS_MODEL ? DEFAULT_MALE_TTS_SPEAKER : undefined)) : undefined) ?? speakers[languageCode] ?? speaker,
    }),
    ...(typeof pace === "number" || typeof paceFactor === "number" || pick?.pace ? { pace: Math.min(1.5, Math.max(0.5, (pace ?? 1) * (paceFactor ?? 1) * (pick?.pace ?? 1))) } : {}),
    ...(typeof (pick?.temperature ?? temperature) === "number" ? { temperature: pick?.temperature ?? temperature } : {}),
    };
  };
  return {
    async stream(text, languageCode, opts) {
      if (text.length > TTS_STREAM_MAX_CHARS) throw new ProviderError("sarvam", "rejected", `Reply is longer than ${TTS_STREAM_MAX_CHARS} characters.`);
      const res = await providerFetch(
        "sarvam",
        f,
        `${baseUrl}/text-to-speech/stream`,
        {
          method: "POST",
          headers: { "api-subscription-key": apiKey, "content-type": "application/json" },
          body: JSON.stringify({ ...common(text, languageCode, opts?.voice, opts?.pace), output_audio_codec: "mp3", speech_sample_rate: 22050, enable_preprocessing: true }),
        },
        // The timeout also bounds reading the body, so it must cover the longest reply being spoken.
        { signal: opts?.signal, timeoutMs: Math.max(timeoutMs, 30_000) },
      );
      if (!res.body) throw new ProviderError("sarvam", "unavailable", "Sarvam returned no audio.");
      return { body: res.body, contentType: res.headers.get("content-type") ?? "audio/mpeg" };
    },
    async speak(text, languageCode, opts) {
      if (text.length > TTS_MAX_CHARS) throw new ProviderError("sarvam", "rejected", `Reply is longer than ${TTS_MAX_CHARS} characters.`);
      const res = await providerFetch(
        "sarvam",
        f,
        `${baseUrl}/text-to-speech`,
        {
          method: "POST",
          headers: { "api-subscription-key": apiKey, "content-type": "application/json" },
          body: JSON.stringify({ ...common(text, languageCode, opts?.voice, opts?.pace), output_audio_codec: "wav", enable_preprocessing: true }),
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
