import { z } from "zod";
import { requireRole } from "@/server/auth/sessions";
import { AppError } from "@/server/errors";
import { clientIp, route, sessionFromRequest } from "@/server/http";
import { getProviders } from "@/server/providers";
import { consumeRateLimit } from "@/server/rate-limit";
import { COMPANION_VOICES, getSetup, SETUP_LANGUAGES } from "@/server/voice/persona";
import type { VoiceLanguage } from "@/server/voice/language";

export const dynamic = "force-dynamic";

// One fixed sentence per language, so choosing a voice means hearing it. Short on purpose: the voice costs credits per character.
const SAMPLE: Record<VoiceLanguage, string> = {
  "te-IN": "నమస్కారం అండి, నేను ఎ వాయిస్ అవేని. మీరు పిలిస్తే చాలు, నేను ఇక్కడే ఉంటాను.",
  "hi-IN": "नमस्ते जी, मैं ए वॉइस अवे हूँ। आप बुलाइए, मैं यहीं हूँ।",
  "en-IN": "Hello, I'm A Voice Away. Call me any time, I'm right here.",
};
const kept = new Map<string, { audio: Uint8Array; contentType: string }>();

/** Plays a short sample of the chosen voice in the elder's language. Not a care action; it stores nothing but a copy in memory. */
export const GET = route(async (req) => {
  const actor = requireRole(await sessionFromRequest(req), "elder");
  const voice = z.enum(COMPANION_VOICES).safeParse(req.nextUrl.searchParams.get("voice"));
  if (!voice.success) throw new AppError(400, "bad_request", "Choose a woman's or a man's voice.");
  // Optionally preview another language (the onboarding language list); otherwise the elder's own.
  const asked = z.enum(SETUP_LANGUAGES).safeParse(req.nextUrl.searchParams.get("language"));
  const language: VoiceLanguage = asked.success ? asked.data : (await getSetup(actor.userId)).language;
  const key = `${voice.data}:${language}`;
  let clip = kept.get(key);
  if (!clip) {
    const limit = await consumeRateLimit(`sample:${actor.userId}:${clientIp(req)}`, 12, 3600);
    if (!limit.allowed) throw new AppError(429, "rate_limited", "That was a lot of samples. Please try again a little later.");
    clip = await getProviders().tts.speak(SAMPLE[language], language, { voice: voice.data, signal: req.signal });
    kept.set(key, clip);
  }
  return new Response(clip.audio as BodyInit, { headers: { "content-type": clip.contentType, "cache-control": "private, max-age=3600" } });
});
