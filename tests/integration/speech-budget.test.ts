import { describe, expect, it } from "vitest";
import { AppError } from "@/server/errors";
import { budgetedStt, budgetedTts, budgetFromEnv, chargeStt, chargeTts, wavSeconds, type SpeechBudget } from "@/server/voice/budget";
import type { SttProvider, TtsProvider } from "@/server/providers/types";
import { withCleanDatabase } from "./helpers";

withCleanDatabase();

const tight: SpeechBudget = { sttSecondsPerDay: 10, sttSecondsTotal: 15, ttsCharsPerDay: 100, ttsCharsTotal: 150 };
const refused = async (p: Promise<unknown>) => p.then(() => null, (e) => e);
const wav = (seconds: number) => new Uint8Array(44 + seconds * 32_000);

describe("speech budget", () => {
  it("counts audio in whole seconds, never zero", () => {
    expect(wavSeconds(wav(3))).toBe(3);
    expect(wavSeconds(new Uint8Array(44 + 32_001))).toBe(2);
    expect(wavSeconds(new Uint8Array(10))).toBe(1);
  });

  it("reads limits from the environment and ignores bad values", () => {
    expect(budgetFromEnv({ STT_SECONDS_PER_DAY: "60", TTS_CHARS_TOTAL: "abc", TTS_CHARS_PER_DAY: "-5" })).toMatchObject({ sttSecondsPerDay: 60, ttsCharsTotal: 6000, ttsCharsPerDay: 3000 });
  });

  it("refuses speech-to-text once the daily seconds are used, with a message that points to typing and Call 112", async () => {
    await chargeStt(6, tight);
    await chargeStt(4, tight);
    const err = await refused(chargeStt(1, tight));
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ status: 429, code: "speech_budget" });
    expect(err.message).toMatch(/type/i);
    expect(err.message).toMatch(/Call 112/);
  });

  it("enforces the 30-day total even when the daily limit has room", async () => {
    const wide = { ...tight, sttSecondsPerDay: 1000, sttSecondsTotal: 12 };
    await chargeStt(12, wide);
    expect(await refused(chargeStt(1, wide))).toMatchObject({ code: "speech_budget" });
  });

  it("a refused call spends nothing and never reaches the provider", async () => {
    let calls = 0;
    const inner: SttProvider = { transcribe: async () => (calls++, { text: "hi", languageCode: "en-IN", languageProbability: 1 }) };
    const stt = budgetedStt(inner, tight);
    await stt.transcribe(wav(8));
    expect(await refused(stt.transcribe(wav(8)))).toMatchObject({ code: "speech_budget" });
    expect(calls).toBe(1);
    // The refused 8 seconds were not counted: 2 seconds are still left today.
    await stt.transcribe(wav(2));
    expect(calls).toBe(2);
  });

  it("charges text-to-speech by characters, for both whole clips and streams, and refuses past the limit", async () => {
    let spoke = 0;
    const inner: TtsProvider = {
      speak: async () => (spoke++, { audio: new Uint8Array([1]), contentType: "audio/mpeg" }),
      stream: async () => (spoke++, { body: new Response("x").body!, contentType: "audio/mpeg" }),
    };
    const tts = budgetedTts(inner, tight);
    await tts.speak("a".repeat(60), "en-IN");
    await tts.stream!("b".repeat(40), "en-IN");
    expect(await refused(tts.speak("c", "en-IN"))).toMatchObject({ status: 429, code: "speech_budget" });
    expect(spoke).toBe(2);
    expect(await refused(chargeTts(1, tight))).toMatchObject({ code: "speech_budget" });
  });

  it("simultaneous calls cannot overspend: 6 parallel 3-second clips against 10 seconds let exactly 3 through", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => refused(chargeStt(3, tight))));
    expect(results.filter((r) => r === null)).toHaveLength(3);
  });

  it("a provider without streaming stays without streaming", () => {
    expect(budgetedTts({ speak: async () => ({ audio: new Uint8Array(), contentType: "x" }) }, tight).stream).toBeUndefined();
  });
});
