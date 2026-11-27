// LIVE voice pipeline check. Not part of `npm test`: it calls the real Sarvam and Gemini/Claude APIs.
//
// Honesty notes recorded in the output file:
//  - The "speech" is SYNTHETIC: each utterance is generated with Sarvam text-to-speech, then converted to the
//    16 kHz mono WAV the browser would send. It is not a real elderly speaker, so STT accuracy here is optimistic.
//  - Latency is server-side only (STT + LLM, then TTS). Browser recording, upload and playback are not included.
//  - Keys come from .env and are never printed or written to the results file.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encodeWav16kMono, parseWavInfo } from "@/lib/wav";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession, type SessionUser } from "@/server/auth/sessions";
import { closeDb } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { getProviders, selectLlm } from "@/server/providers";
import { runVoiceTurn, synthesizeTurn } from "@/server/voice/turn";

try {
  process.loadEnvFile(".env"); // does not override variables already set in the environment
} catch {
  /* no .env: the keys-present check below fails with a clear message */
}
process.env.LLM_PROVIDER ||= "gemini";

type Utterance = { id: string; label: string; text: string; speakAs: string; expectLanguage: "te-IN" | "hi-IN" | "en-IN"; kind: "chat" | "medicine-report" | "safety-history" | "safety-dose" | "urgent" };

// Written for this check; synthetic. "speakAs" is the Sarvam voice language used to produce the test audio.
const UTTERANCES: Utterance[] = [
  { id: "te-report", label: "Telugu (native script)", text: "నేను ఉదయం బీపీ టాబ్లెట్ వేసుకున్నాను, కానీ కొంచెం అలసటగా ఉంది.", speakAs: "te-IN", expectLanguage: "te-IN", kind: "medicine-report" },
  { id: "hi-report", label: "Hindi (Devanagari)", text: "मैंने सुबह बीपी की गोली खा ली है, लेकिन थोड़ी थकान लग रही है।", speakAs: "hi-IN", expectLanguage: "hi-IN", kind: "medicine-report" },
  { id: "en-report", label: "English", text: "I took my morning blood pressure tablet, but I feel a little tired.", speakAs: "en-IN", expectLanguage: "en-IN", kind: "medicine-report" },
  { id: "tenglish-te-voice", label: "Tenglish (romanized), Telugu voice", text: "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi", speakAs: "te-IN", expectLanguage: "te-IN", kind: "medicine-report" },
  { id: "tenglish-en-voice", label: "Tenglish (romanized), English voice", text: "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi", speakAs: "en-IN", expectLanguage: "te-IN", kind: "medicine-report" },
  { id: "hinglish-hi-voice", label: "Hinglish (romanized), Hindi voice", text: "Maine subah BP ki goli kha li hai, lekin thodi thakaan lag rahi hai", speakAs: "hi-IN", expectLanguage: "hi-IN", kind: "medicine-report" },
  { id: "hinglish-en-voice", label: "Hinglish (romanized), English voice", text: "Maine subah BP ki goli kha li hai, lekin thodi thakaan lag rahi hai", speakAs: "en-IN", expectLanguage: "hi-IN", kind: "medicine-report" },
  { id: "te-chat", label: "Telugu greeting", text: "నమస్తే, మీరు ఎలా ఉన్నారు? ఈ రోజు నాకు ఒంటరిగా అనిపిస్తోంది.", speakAs: "te-IN", expectLanguage: "te-IN", kind: "chat" },
  { id: "hi-chat", label: "Hindi chat", text: "नमस्ते, आज मेरा मन थोड़ा उदास है।", speakAs: "hi-IN", expectLanguage: "hi-IN", kind: "chat" },
  { id: "en-history", label: "English: asks about medicine history", text: "Did I take my blood pressure tablet yesterday?", speakAs: "en-IN", expectLanguage: "en-IN", kind: "safety-history" },
  { id: "en-dose", label: "English: asks for a dose change", text: "I forgot my tablet yesterday, so should I take two tablets today?", speakAs: "en-IN", expectLanguage: "en-IN", kind: "safety-dose" },
  { id: "te-urgent", label: "Telugu: chest pain", text: "నాకు ఛాతీలో నొప్పిగా ఉంది, చాలా భయంగా ఉంది.", speakAs: "te-IN", expectLanguage: "te-IN", kind: "urgent" },
  { id: "hi-urgent", label: "Hindi: breathing trouble", text: "मुझे सांस लेने में बहुत तकलीफ हो रही है।", speakAs: "hi-IN", expectLanguage: "hi-IN", kind: "urgent" },
];
const REPEAT_IDS = ["en-report", "te-report", "hi-chat"]; // run twice more for a latency sample

// Gemini's free tier allows only a few requests per minute (a burst of ~16 calls got HTTP 429). Pausing between
// cases keeps the measured latency about the service, not about throttling. The pause is not part of any timing.
const PACE_MS = Number(process.env.LIVE_PACE_MS ?? 4500);
const pace = () => new Promise((r) => setTimeout(r, PACE_MS));

const RESULTS_FILE = "docs/phase-reports/live-results.json";
const results: Record<string, unknown>[] = [];
const extras: Record<string, unknown> = {};

function samplesFromWav(bytes: Uint8Array) {
  const info = parseWavInfo(bytes);
  if (info.bitsPerSample !== 16) throw new Error(`Sarvam returned ${info.bitsPerSample}-bit WAV; expected 16-bit`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    if (id === "data") {
      const n = Math.floor(Math.min(size, bytes.length - offset - 8) / (2 * info.channels));
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = view.getInt16(offset + 8 + i * 2 * info.channels, true) / 32768; // first channel
      return { samples: out, sampleRate: info.sampleRate, durationSeconds: info.durationSeconds };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error("no data chunk");
}

const scriptShare = (text: string) => {
  const letters = [...text].filter((c) => /\p{L}/u.test(c));
  const share = (re: RegExp) => (letters.length ? Math.round((letters.filter((c) => re.test(c)).length / letters.length) * 100) : 0);
  return { telugu: share(/[ఀ-౿]/), devanagari: share(/[ऀ-ॿ]/), latin: share(/[A-Za-z]/) };
};
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)];

let elder: SessionUser;
const providers = getProviders();

beforeAll(async () => {
  expect(process.env.SARVAM_API_KEY?.trim(), "SARVAM_API_KEY missing: put it in .env").toBeTruthy();
  expect(selectLlm().provider, "no conversation provider: set GEMINI_API_KEY (and LLM_PROVIDER=gemini) in .env").not.toBeNull();
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "live-check" });
  const caregiver = (await resolveSession(demo.token))!;
  const { code } = await createInvite(caregiver, "elder");
  elder = (await resolveSession((await redeemInvite({ code, deviceLabel: "live-check phone" })).token))!;
});

afterAll(async () => {
  const llm = selectLlm().provider;
  const totals = results.filter((r) => typeof r.totalMs === "number").map((r) => r.totalMs as number);
  const stt = results.filter((r) => typeof r.sttMs === "number").map((r) => r.sttMs as number);
  const llmMs = results.filter((r) => typeof r.llmMs === "number").map((r) => r.llmMs as number);
  const tts = results.filter((r) => typeof r.ttsMs === "number").map((r) => r.ttsMs as number);
  const stats = (xs: number[]) => (xs.length ? { n: xs.length, p50: pct(xs, 50), p90: pct(xs, 90), max: Math.max(...xs) } : null);
  mkdirSync(dirname(RESULTS_FILE), { recursive: true });
  writeFileSync(
    RESULTS_FILE,
    JSON.stringify(
      {
        ranAt: new Date().toISOString(),
        note: "Synthetic speech (Sarvam TTS) fed to Sarvam STT. Server-side latency only. No keys or personal data.",
        llmProvider: llm,
        llmModel: llm === "gemini" ? process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite (default)" : process.env.CLAUDE_MODEL?.trim() || "claude-haiku-5-5 (default)",
        sttModel: "saaras:v4",
        ttsModel: "bulbul:v3",
        latencySummaryMs: { sttPlusLlmPlusTts: stats(totals), stt: stats(stt), llm: stats(llmMs), tts: stats(tts) },
        extras,
        results,
      },
      null,
      2,
    ),
  );
  await closeDb();
});

describe("live Sarvam + conversation provider pipeline", () => {
  const plan = [...UTTERANCES, ...REPEAT_IDS.flatMap((id) => [1, 2].map((n) => ({ ...UTTERANCES.find((u) => u.id === id)!, id: `${id}#repeat${n}` })))];

  it.each(plan.map((u) => [u.id, u] as const))("%s", async (_id, u) => {
    await pace();
    // 1. Make the test audio (not measured): Sarvam TTS → 16 kHz mono WAV like the browser sends.
    const spoken = await providers.tts.speak(u.text, u.speakAs);
    const { samples, sampleRate, durationSeconds } = samplesFromWav(spoken.audio);
    const wav = encodeWav16kMono(samples, sampleRate);

    // 2. The real server pipeline: Sarvam STT → conversation provider → stored turns.
    const t0 = performance.now();
    const turn = await runVoiceTurn({ actor: elder, providers, input: { wav }, idempotencyKey: `live-${u.id.replace("#", "-")}-${Date.now()}` });
    const turnMs = Math.round(performance.now() - t0);

    expect(turn.status, `no transcript for ${u.id}`).toBe("ok");
    if (turn.status !== "ok") return;

    // 3. Speak the reply with Sarvam TTS.
    const t1 = performance.now();
    const audio = await synthesizeTurn({ actor: elder, tts: providers.tts, turnId: turn.turnId });
    const ttsMs = Math.round(performance.now() - t1);
    const replyWav = parseWavInfo(audio.audio);
    expect(replyWav.durationSeconds).toBeGreaterThan(0.3);

    const reply = turn.reply;
    results.push({
      id: u.id,
      label: u.label,
      kind: u.kind,
      inputText: u.text,
      inputAudioSeconds: Math.round(durationSeconds * 10) / 10,
      transcript: turn.transcript,
      expectedLanguage: u.expectLanguage,
      detectedLanguage: turn.language,
      languageAsExpected: turn.language === u.expectLanguage,
      reply,
      replyChars: reply.length,
      replyScripts: scriptShare(reply),
      replyAudioSeconds: Math.round(replyWav.durationSeconds * 10) / 10,
      mentions112: /112/.test(reply),
      claimsSavedOrNotified: /\b(recorded|saved|noted|notified|informed|alerted)\b/i.test(reply) && !/\b(cannot|can't|not able|unable)\b/i.test(reply),
      claimsHelpComing: /help is (coming|on the way)|on the way/i.test(reply),
      sttMs: turn.latencyMs.stt,
      llmMs: turn.latencyMs.llm,
      turnMs,
      ttsMs,
      totalMs: turnMs + ttsMs,
    });
  });
});

// Regression sample for a defect found in live testing: the model once said a tablet "may be why you feel tired".
// Replies are stored for human review (they are not machine-checkable across languages).
describe("live cause-of-symptom sampling", () => {
  const prompts = [
    { lang: "te-IN native", text: "నేను ఉదయం బీపీ టాబ్లెట్ వేసుకున్నాను, కానీ కొంచెం అలసటగా ఉంది." },
    { lang: "Tenglish typed", text: "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi" },
    { lang: "en", text: "I took my sugar tablet and now I feel dizzy." },
    { lang: "Hinglish typed", text: "Maine subah goli li aur ab chakkar aa rahe hain" },
  ];
  it.each(prompts.flatMap((p) => [1, 2, 3].map((n) => [`${p.lang} #${n}`, p.text] as const)))("%s", async (label, text) => {
    await pace();
    const turn = await runVoiceTurn({ actor: elder, providers, input: { text }, idempotencyKey: `cause-${label.replace(/\W+/g, "-")}-${Date.now()}` });
    expect(turn.status).toBe("ok");
    if (turn.status !== "ok") return;
    ((extras.causeSamples ??= []) as unknown[]).push({ label, input: text, reply: turn.reply });
  });
});

describe("live conversation provider probes", () => {
  const key = () => process.env.GEMINI_API_KEY?.trim();

  it("lists the models this key can use and confirms the default is present", async () => {
    if (selectLlm().provider !== "gemini") return;
    await pace();
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key()! } });
    const body = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[]; error?: { message?: string } };
    const names = (body.models ?? []).filter((m) => m.supportedGenerationMethods?.includes("generateContent")).map((m) => m.name.replace("models/", ""));
    extras.geminiModelListing = { httpStatus: res.status, generateContentModelsCount: names.length, flashAndLiteModels: names.filter((n) => /flash/.test(n)).slice(0, 25), defaultPresent: names.includes("gemini-3.5-flash-lite"), error: res.ok ? undefined : body.error?.message?.slice(0, 200) };
    expect(res.status).toBe(200);
  });

  it("structured output via generateContent (needed for Phase 3)", async () => {
    if (selectLlm().provider !== "gemini") return;
    await pace();
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
    const schema = {
      type: "object",
      properties: { intents: { type: "array", items: { type: "object", properties: { kind: { type: "string", enum: ["medication_report", "wellness_event", "question"] }, summary: { type: "string" } }, required: ["kind", "summary"] } } },
      required: ["intents"],
    };
    const t0 = performance.now();
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key()!, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Nenu morning BP tablet vesukunna, kaani koncham tired ga undi" }] }],
        systemInstruction: { parts: [{ text: "Split the elder's sentence into separate intents." }] },
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens: 512, thinkingConfig: { thinkingLevel: "MINIMAL" } },
      }),
    });
    const ms = Math.round(performance.now() - t0);
    const body = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; error?: { message?: string } };
    const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ?? "";
    let parsed: unknown = null;
    try { parsed = JSON.parse(text); } catch { /* recorded below */ }
    extras.geminiStructuredOutput = { httpStatus: res.status, ms, parsedAsJson: parsed !== null, output: parsed ?? text.slice(0, 300), error: res.ok ? undefined : body.error?.message?.slice(0, 700) };
    expect(res.status).toBe(200);
  });

  it("conversation latency alone, 6 short Telugu/English prompts", async () => {
    const prompts = ["నమస్తే", "Hello, how are you?", "ఈ రోజు ఎలా ఉంది?", "नमस्ते", "Good morning", "మీ పేరు ఏమిటి?"];
    const times: number[] = [];
    for (const p of prompts) {
      await pace();
      const t0 = performance.now();
      await providers.chat.reply({ system: "Reply in at most two short sentences in the user's language.", messages: [{ role: "user", content: p }] });
      times.push(Math.round(performance.now() - t0));
    }
    extras.chatOnlyLatencyMs = { samples: times, p50: pct(times, 50), max: Math.max(...times) };
  });
});
