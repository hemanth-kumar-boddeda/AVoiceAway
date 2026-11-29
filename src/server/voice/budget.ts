import { AppError } from "@/server/errors";
import { spendBudgets } from "@/server/rate-limit";
import type { SttProvider, TtsProvider } from "@/server/providers/types";

/**
 * The enforceable speech budget. Every call that costs money is charged BEFORE it is made, in the units the provider bills:
 * seconds of audio for speech-to-text and characters for text-to-speech. Counted atomically in Postgres, so it holds across
 * restarts and instances. When a budget is used up the call is refused with a clear message; nothing is sent to the provider.
 *
 * Typing, the Call 112 link, the alert button and the fixed emergency guidance (prerecorded clips, then the phone's own voice)
 * never depend on this budget, so running out of speech can never block help.
 *
 * Defaults are sized to the approved hackathon allowance (about 40 rupees of live speech at Sarvam's published prices:
 * roughly 0.49 rupees per minute of speech-to-text and 2 rupees per 1,000 characters of Bulbul v4 Flash). The provider returns
 * no cost, so these are limits on usage, and the Sarvam dashboard stays the source of truth for actual spend.
 */
export type SpeechBudget = { sttSecondsPerDay: number; sttSecondsTotal: number; ttsCharsPerDay: number; ttsCharsTotal: number };

const DAY = 86_400;
const TOTAL_WINDOW = 30 * DAY;
export const DEFAULT_BUDGET: SpeechBudget = { sttSecondsPerDay: 900, sttSecondsTotal: 3600, ttsCharsPerDay: 3000, ttsCharsTotal: 6000 };

const whole = (v: string | undefined) => {
  const n = Number(v?.trim());
  return v?.trim() && Number.isInteger(n) && n >= 0 ? n : undefined;
};

export function budgetFromEnv(env: Record<string, string | undefined> = process.env): SpeechBudget {
  return {
    sttSecondsPerDay: whole(env.STT_SECONDS_PER_DAY) ?? DEFAULT_BUDGET.sttSecondsPerDay,
    sttSecondsTotal: whole(env.STT_SECONDS_TOTAL) ?? DEFAULT_BUDGET.sttSecondsTotal,
    ttsCharsPerDay: whole(env.TTS_CHARS_PER_DAY) ?? DEFAULT_BUDGET.ttsCharsPerDay,
    ttsCharsTotal: whole(env.TTS_CHARS_TOTAL) ?? DEFAULT_BUDGET.ttsCharsTotal,
  };
}

/** Whole seconds in a 16 kHz mono 16-bit WAV (44-byte header), rounded up. Anything else is counted at its byte length, never less. */
export function wavSeconds(wav: Uint8Array): number {
  return Math.max(1, Math.ceil(Math.max(0, wav.length - 44) / 32_000));
}

const RESTING = "Voice is resting for now to keep costs under control. You can still type to AVoiceAway, and Call 112 is always available.";
const exhausted = (what: string) => new AppError(429, "speech_budget", `${RESTING} (${what} limit reached)`);

/** Charges the daily and the 30-day budget together, all or nothing: a refused call spends neither. */
async function charge(kind: "stt" | "tts", amount: number, day: number, total: number, what: string) {
  const { allowed } = await spendBudgets(
    [
      { key: `speech:${kind}:day`, limit: day, windowSeconds: DAY },
      { key: `speech:${kind}:total`, limit: total, windowSeconds: TOTAL_WINDOW },
    ],
    amount,
  );
  if (!allowed) throw exhausted(what);
}

export const chargeStt = (seconds: number, b = budgetFromEnv()) => charge("stt", seconds, b.sttSecondsPerDay, b.sttSecondsTotal, "listening");
export const chargeTts = (chars: number, b = budgetFromEnv()) => charge("tts", chars, b.ttsCharsPerDay, b.ttsCharsTotal, "speaking");

/** Wraps real providers so no code path can reach them without being charged. */
export function budgetedStt(inner: SttProvider, b?: SpeechBudget): SttProvider {
  return { transcribe: async (wav, opts) => (await chargeStt(wavSeconds(wav), b), inner.transcribe(wav, opts)) };
}

export function budgetedTts(inner: TtsProvider, b?: SpeechBudget): TtsProvider {
  const stream = inner.stream?.bind(inner);
  return {
    speak: async (text, lang, opts) => (await chargeTts(text.length, b), inner.speak(text, lang, opts)),
    ...(stream ? { stream: async (text: string, lang: string, opts?: Parameters<TtsProvider["speak"]>[2]) => (await chargeTts(text.length, b), stream(text, lang, opts)) } : {}),
  };
}
