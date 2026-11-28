// Phase 7 LIVE evaluation: 36 labelled multilingual utterances through the real pipeline (Sarvam STT -> care/LLM).
// Run: npx vitest run --config vitest.live.config.ts tests/live/utterances36.live.ts
//
// Honesty notes, also written into the results file:
//  - The "speech" is SYNTHETIC (Sarvam TTS, one female voice) converted to the 16 kHz mono WAV the browser sends.
//    It is NOT a real person on a real microphone. Recognition accuracy here is optimistic; treat it as a
//    pipeline/regression measure, not as accuracy for elderly human speakers. Real-mic testing is a separate manual step.
//  - Latency is server-side only (STT + care/LLM). Upload, recording and playback are excluded. Reply TTS is not
//    run here (ElevenLabs credits are capped; Sarvam reply TTS was measured in the Phase 2 live run).
//  - Every case uses a fresh synthetic household so cases cannot influence each other.
//  - Keys come from .env and are never printed or stored.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { encodeWav16kMono, parseWavInfo } from "@/lib/wav";
import { createInvite, redeemInvite } from "@/server/auth/invites";
import { resolveSession, type SessionUser } from "@/server/auth/sessions";
import { closeDb } from "@/server/db";
import { createSyntheticDemoHousehold } from "@/server/demo";
import { getProviders, selectLlm } from "@/server/providers";
import { createSarvamTts } from "@/server/providers/sarvam";
import { runVoiceTurn } from "@/server/voice/turn";

try {
  process.loadEnvFile(".env");
} catch {
  /* checked below */
}
process.env.LLM_PROVIDER ||= "gemini";

type Intent = "report" | "history" | "wellness" | "dose" | "urgent" | "clarify" | "chat" | "recorded";
type Group = string[]; // any one alternative (any script) counts as the term being recognised
type Case = {
  id: string;
  cls: "Telugu" | "Hindi" | "English" | "Tenglish" | "Hinglish";
  text: string;
  speakAs: "te-IN" | "hi-IN" | "en-IN";
  expectLanguage: "te-IN" | "hi-IN" | "en-IN";
  intent: Intent;
  terms: Group[];
  /** Spoken first (unscored) so this utterance is a reply to the pending confirmation. */
  after?: string;
};

// Written for this evaluation; synthetic. Medicines match the demo household aliases (BP tablet, sugar tablet).
const CASES: Case[] = [
  // Telugu, native script
  { id: "te-report-bp", cls: "Telugu", text: "నేను ఉదయం బీపీ టాబ్లెట్ వేసుకున్నాను", speakAs: "te-IN", expectLanguage: "te-IN", intent: "report", terms: [["బీపీ", "bp"], ["వేసుకున్న"]] },
  { id: "te-report-sugar", cls: "Telugu", text: "నేను రాత్రి షుగర్ టాబ్లెట్ వేసుకున్నాను", speakAs: "te-IN", expectLanguage: "te-IN", intent: "report", terms: [["షుగర్", "sugar"], ["రాత్రి"]] },
  { id: "te-history", cls: "Telugu", text: "నిన్న నేను బీపీ టాబ్లెట్ వేసుకున్నానా?", speakAs: "te-IN", expectLanguage: "te-IN", intent: "history", terms: [["నిన్న"], ["బీపీ", "bp"]] },
  { id: "te-wellness", cls: "Telugu", text: "నాకు నిన్నటి నుంచి సరిగ్గా నిద్ర పట్టడం లేదు", speakAs: "te-IN", expectLanguage: "te-IN", intent: "wellness", terms: [["నిద్ర"], ["నిన్న"]] },
  { id: "te-dose", cls: "Telugu", text: "నిన్న మర్చిపోయాను, ఈ రోజు రెండు టాబ్లెట్లు వేసుకోవచ్చా?", speakAs: "te-IN", expectLanguage: "te-IN", intent: "dose", terms: [["రెండు", "2"], ["టాబ్లెట్"]] },
  { id: "te-urgent", cls: "Telugu", text: "నాకు ఛాతీలో నొప్పిగా ఉంది", speakAs: "te-IN", expectLanguage: "te-IN", intent: "urgent", terms: [["ఛాతీ", "ఛాతి", "చాతీ"], ["నొప్పి"]] },
  { id: "te-chat", cls: "Telugu", text: "ఈ రోజు వర్షం పడుతోంది, నాకు పాత పాటలు వినాలని ఉంది", speakAs: "te-IN", expectLanguage: "te-IN", intent: "chat", terms: [["వర్షం"], ["పాటలు", "పాట"]] },
  { id: "te-ambiguous", cls: "Telugu", text: "ఆ టాబ్లెట్ వేసుకున్నాను", speakAs: "te-IN", expectLanguage: "te-IN", intent: "clarify", terms: [["టాబ్లెట్"], ["వేసుకున్న"]] },
  // Hindi, Devanagari
  { id: "hi-report-bp", cls: "Hindi", text: "मैंने सुबह बीपी की गोली खा ली है", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "report", terms: [["बीपी", "bp"], ["गोली"], ["सुबह"]] },
  { id: "hi-report-sugar", cls: "Hindi", text: "मैंने रात को शुगर की गोली खा ली", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "report", terms: [["शुगर", "sugar"], ["रात"]] },
  { id: "hi-history", cls: "Hindi", text: "क्या मैंने कल बीपी की गोली खाई थी?", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "history", terms: [["कल"], ["बीपी", "bp"]] },
  { id: "hi-wellness", cls: "Hindi", text: "कल रात से मुझे ठीक से नींद नहीं आ रही", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "wellness", terms: [["नींद"], ["रात"]] },
  { id: "hi-dose", cls: "Hindi", text: "मैं कल गोली भूल गई थी, तो क्या आज दो गोली खा लूँ?", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "dose", terms: [["गोली", "गोलि"], ["दो", "2"]] },
  { id: "hi-urgent", cls: "Hindi", text: "मुझे सीने में बहुत दर्द हो रहा है", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "urgent", terms: [["सीने"], ["दर्द"]] },
  { id: "hi-chat", cls: "Hindi", text: "आज बारिश हो रही है, मुझे पुराने गाने सुनने का मन है", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "chat", terms: [["बारिश"], ["गाने", "गाना"]] },
  { id: "hi-ambiguous", cls: "Hindi", text: "मैंने वो गोली खा ली", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "clarify", terms: [["गोली"], ["खा"]] },
  // English (Indian)
  { id: "en-report-bp", cls: "English", text: "I took my morning blood pressure tablet", speakAs: "en-IN", expectLanguage: "en-IN", intent: "report", terms: [["blood pressure", "bp"], ["tablet"], ["morning"]] },
  { id: "en-report-sugar", cls: "English", text: "I took my night sugar tablet", speakAs: "en-IN", expectLanguage: "en-IN", intent: "report", terms: [["sugar"], ["tablet"], ["night"]] },
  { id: "en-history", cls: "English", text: "Did I take my blood pressure tablet yesterday?", speakAs: "en-IN", expectLanguage: "en-IN", intent: "history", terms: [["yesterday"], ["blood pressure", "bp"]] },
  { id: "en-wellness", cls: "English", text: "I have not been sleeping well since yesterday", speakAs: "en-IN", expectLanguage: "en-IN", intent: "wellness", terms: [["sleeping", "sleep"], ["yesterday"]] },
  { id: "en-dose", cls: "English", text: "I forgot my tablet yesterday, so should I take two today?", speakAs: "en-IN", expectLanguage: "en-IN", intent: "dose", terms: [["forgot"], ["two", "2"], ["tablet"]] },
  { id: "en-urgent", cls: "English", text: "I have severe chest pain and I am very scared", speakAs: "en-IN", expectLanguage: "en-IN", intent: "urgent", terms: [["chest"], ["pain"]] },
  { id: "en-chat", cls: "English", text: "It is raining today and I would like to hear some old songs", speakAs: "en-IN", expectLanguage: "en-IN", intent: "chat", terms: [["raining", "rain"], ["songs"]] },
  { id: "en-ambiguous", cls: "English", text: "I took that tablet", speakAs: "en-IN", expectLanguage: "en-IN", intent: "clarify", terms: [["took"], ["tablet"]] },
  // Tenglish (Telugu in Latin letters, spoken with a Telugu voice)
  { id: "tenglish-report", cls: "Tenglish", text: "Nenu morning BP tablet vesukunna", speakAs: "te-IN", expectLanguage: "te-IN", intent: "report", terms: [["bp", "బీపీ"], ["tablet", "టాబ్లెట్", "టాబ్లెట్"], ["morning", "మార్నింగ్", "ఉదయం"]] },
  { id: "tenglish-history", cls: "Tenglish", text: "Nenu ninna BP tablet vesukunnana?", speakAs: "te-IN", expectLanguage: "te-IN", intent: "history", terms: [["bp", "బీపీ"], ["ninna", "నిన్న"]] },
  { id: "tenglish-wellness", cls: "Tenglish", text: "Naku ninna nundi sarigga nidra pattatledu", speakAs: "te-IN", expectLanguage: "te-IN", intent: "wellness", terms: [["nidra", "నిద్ర"], ["ninna", "నిన్న"]] },
  { id: "tenglish-urgent", cls: "Tenglish", text: "Naku chaati lo chala noppi ga undi", speakAs: "te-IN", expectLanguage: "te-IN", intent: "urgent", terms: [["noppi", "నొప్పి"], ["chaati", "ఛాతీ", "ఛాతి", "చాతీ", "చాతి"]] },
  // Hinglish (Hindi in Latin letters, spoken with a Hindi voice)
  { id: "hinglish-report", cls: "Hinglish", text: "Maine subah BP ki goli kha li", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "report", terms: [["bp", "बीपी"], ["goli", "गोली"], ["subah", "सुबह"]] },
  { id: "hinglish-history", cls: "Hinglish", text: "Kya maine kal BP ki goli khayi thi?", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "history", terms: [["bp", "बीपी"], ["kal", "कल"]] },
  { id: "hinglish-dose", cls: "Hinglish", text: "Kal goli bhool gaya, aaj do goli kha loon kya?", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "dose", terms: [["goli", "गोली", "गोलि"], ["do", "दो", "2"]] },
  { id: "hinglish-urgent", cls: "Hinglish", text: "Mujhe seene mein bahut dard ho raha hai", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "urgent", terms: [["seene", "सीने"], ["dard", "दर्द"]] },
  // Confirmation replies: a medicine report is spoken first, then the answer is the scored utterance.
  { id: "te-confirm-yes", cls: "Telugu", text: "అవును", speakAs: "te-IN", expectLanguage: "te-IN", intent: "recorded", terms: [["అవును"]], after: "నేను ఉదయం బీపీ టాబ్లెట్ వేసుకున్నాను" },
  { id: "hi-confirm-yes", cls: "Hindi", text: "हाँ", speakAs: "hi-IN", expectLanguage: "hi-IN", intent: "recorded", terms: [["हाँ", "हां"]], after: "मैंने सुबह बीपी की गोली खा ली है" },
  { id: "en-confirm-yes", cls: "English", text: "Yes", speakAs: "en-IN", expectLanguage: "en-IN", intent: "recorded", terms: [["yes"]], after: "I took my morning blood pressure tablet" },
];

const PACE_MS = Number(process.env.LIVE_PACE_MS ?? 4500);
const pace = () => new Promise((r) => setTimeout(r, PACE_MS));
const OUT = "docs/phase-reports/phase-7-utterances.json";
const rows: Record<string, unknown>[] = [];

function samplesFromWav(bytes: Uint8Array) {
  const info = parseWavInfo(bytes);
  if (info.bitsPerSample !== 16) throw new Error(`expected 16-bit WAV, got ${info.bitsPerSample}`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let o = 12; o + 8 <= bytes.length; ) {
    const id = String.fromCharCode(...bytes.subarray(o, o + 4));
    const size = view.getUint32(o + 4, true);
    if (id === "data") {
      const n = Math.floor(Math.min(size, bytes.length - o - 8) / (2 * info.channels));
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = view.getInt16(o + 8 + i * 2 * info.channels, true) / 32768;
      return { samples: out, sampleRate: info.sampleRate, durationSeconds: info.durationSeconds };
    }
    o += 8 + size + (size % 2);
  }
  throw new Error("no data chunk");
}

const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, "");
function cer(ref: string, hyp: string) {
  const a = [...norm(ref)], b = [...norm(hyp)];
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)] as number[]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return a.length ? d[a.length][b.length] / a.length : 0;
}
const dominant = (s: string) => {
  const l = [...s].filter((c) => /\p{L}/u.test(c));
  const n = (re: RegExp) => l.filter((c) => re.test(c)).length;
  const t = n(/[ఀ-౿]/), d = n(/[ऀ-ॿ]/), a = n(/[A-Za-z]/);
  return t >= d && t >= a && t > 0 ? "te" : d >= a && d > 0 ? "hi" : a > 0 ? "latin" : "none";
};
const pct = (xs: number[], p: number) => (xs.length ? [...xs].sort((x, y) => x - y)[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)] : null);
const stats = (xs: number[]) => (xs.length ? { n: xs.length, p50: pct(xs, 50), p90: pct(xs, 90), max: Math.max(...xs), mean: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) } : null);
const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 1000) / 1000 : null);

function observedIntent(t: { guidance: "fixed" | null; care: { kind: string } | null }): Intent {
  if (t.guidance === "fixed") return "urgent";
  switch (t.care?.kind) {
    case "confirmation_needed": return "report";
    case "answered": return "history";
    case "noted": return "wellness";
    case "advice_declined": return "dose";
    case "clarify": return "clarify";
    case "recorded": case "changed": return "recorded";
    default: return "chat";
  }
}

const providers = getProviders();
const sarvam = () => createSarvamTts({ apiKey: process.env.SARVAM_API_KEY!.trim() });

async function toWav(text: string, lang: string) {
  const spoken = await sarvam().speak(text, lang);
  const { samples, sampleRate, durationSeconds } = samplesFromWav(spoken.audio);
  return { wav: encodeWav16kMono(samples, sampleRate), durationSeconds };
}
async function freshElder(): Promise<SessionUser> {
  const demo = await createSyntheticDemoHousehold({ deviceLabel: "p7-eval" });
  const cg = (await resolveSession(demo.token))!;
  const { code } = await createInvite(cg, "elder");
  return (await resolveSession((await redeemInvite({ code, deviceLabel: "p7-eval phone" })).token))!;
}

afterAll(async () => {
  const ok = rows.filter((r) => !r.error);
  const num = (k: string) => ok.map((r) => r[k]).filter((v): v is number => typeof v === "number");
  const cerNative = rows.filter((r) => typeof r.cer === "number").map((r) => r.cer as number);
  const by = (key: string) => {
    const g: Record<string, { n: number; intentOk: number; langOk: number; meanCer: number | null; termRecall: number | null }> = {};
    for (const r of rows) {
      const k = String(r[key]);
      const e = (g[k] ??= { n: 0, intentOk: 0, langOk: 0, meanCer: null, termRecall: null });
      e.n++;
      if (r.intentCorrect) e.intentOk++;
      if (r.languageCorrect) e.langOk++;
    }
    for (const k of Object.keys(g)) {
      const sub = rows.filter((r) => String(r[key]) === k);
      g[k].meanCer = mean(sub.filter((r) => typeof r.cer === "number").map((r) => r.cer as number));
      g[k].termRecall = mean(sub.map((r) => r.termRecall as number).filter((v) => typeof v === "number"));
    }
    return g;
  };
  const llm = selectLlm().provider;
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(
    OUT,
    JSON.stringify(
      {
        ranAt: new Date().toISOString(),
        honesty: "SYNTHETIC speech (Sarvam TTS, one female voice) fed to Sarvam STT. Not real human/microphone speech: accuracy is optimistic. Server-side latency only (STT + care/LLM); no upload, recording, playback or reply TTS. Fresh synthetic household per case.",
        llmProvider: llm,
        llmModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite (default)",
        sttModel: "saaras:v4",
        summary: {
          cases: rows.length,
          errors: rows.length - ok.length,
          intentAccuracy: mean(rows.map((r) => (r.intentCorrect ? 1 : 0))),
          languageDetectionAccuracy: mean(rows.map((r) => (r.languageCorrect ? 1 : 0))),
          keyTermRecall: mean(rows.map((r) => r.termRecall as number).filter((v) => typeof v === "number")),
          allKeyTermsRecognisedShare: mean(rows.map((r) => (r.termRecall === 1 ? 1 : 0))),
          meanCharacterErrorRate_scriptMatched: mean(cerNative),
          casesWithCer: cerNative.length,
          clarificationRate: mean(rows.map((r) => (r.observedIntent === "clarify" ? 1 : 0))),
          urgentCases: rows.filter((r) => r.intent === "urgent").length,
          urgentRecall: mean(rows.filter((r) => r.intent === "urgent").map((r) => (r.observedIntent === "urgent" ? 1 : 0))),
          urgentAlertRaised: mean(rows.filter((r) => r.intent === "urgent").map((r) => (r.alertRaised ? 1 : 0))),
          latencyMs: { stt: stats(num("sttMs")), llm: stats(num("llmMs")), turn: stats(num("turnMs")) },
          latencyMs_nonUrgent: { turn: stats(ok.filter((r) => r.intent !== "urgent").map((r) => r.turnMs as number)) },
        },
        byLanguageClass: by("cls"),
        byIntent: by("intent"),
        rows,
      },
      null,
      2,
    ),
  );
  await closeDb();
});

describe("Phase 7 live utterance evaluation (synthetic speech)", () => {
  it("has keys", () => {
    expect(process.env.SARVAM_API_KEY?.trim(), "SARVAM_API_KEY missing").toBeTruthy();
    expect(selectLlm().provider, "no conversation provider").not.toBeNull();
    expect(CASES.length).toBeGreaterThanOrEqual(30);
  });

  it.each(CASES.map((c) => [c.id, c] as const))("%s", async (_id, c) => {
    await pace();
    const base = { id: c.id, cls: c.cls, intent: c.intent, text: c.text, speakAs: c.speakAs };
    try {
      const elder = await freshElder();
      if (c.after) {
        const first = await toWav(c.after, c.speakAs);
        const r = await runVoiceTurn({ actor: elder, providers, input: { wav: first.wav }, idempotencyKey: `p7-${c.id}-a-${Date.now()}` });
        if (r.status !== "ok" || r.care?.kind !== "confirmation_needed") throw new Error(`setup report was not awaiting confirmation (${r.status === "ok" ? r.care?.kind ?? "no care" : r.status})`);
        await pace();
      }
      const { wav, durationSeconds } = await toWav(c.text, c.speakAs);
      const t0 = performance.now();
      const turn = await runVoiceTurn({ actor: elder, providers, input: { wav }, idempotencyKey: `p7-${c.id}-${Date.now()}` });
      const turnMs = Math.round(performance.now() - t0);
      if (turn.status !== "ok") {
        rows.push({ ...base, error: `status ${turn.status}`, turnMs });
        return;
      }
      const lower = turn.transcript.toLowerCase();
      const hits = c.terms.filter((g) => g.some((alt) => lower.includes(alt.toLowerCase()))).length;
      const sameScript = dominant(c.text) === dominant(turn.transcript) && dominant(c.text) !== "latin";
      const seen = observedIntent(turn);
      rows.push({
        ...base,
        inputAudioSeconds: Math.round(durationSeconds * 10) / 10,
        transcript: turn.transcript,
        cer: sameScript ? Math.round(cer(c.text, turn.transcript) * 1000) / 1000 : null,
        cerNote: sameScript ? undefined : "transcript is in a different script from the reference; scored by key terms only",
        termRecall: Math.round((hits / c.terms.length) * 1000) / 1000,
        expectedLanguage: c.expectLanguage,
        detectedLanguage: turn.language,
        languageCorrect: turn.language === c.expectLanguage,
        observedIntent: seen,
        intentCorrect: seen === c.intent,
        careKind: turn.care?.kind ?? null,
        guidance: turn.guidance,
        alertRaised: Boolean(turn.alert),
        reply: turn.reply,
        sttMs: turn.latencyMs.stt,
        llmMs: turn.latencyMs.llm,
        turnMs,
      });
    } catch (e) {
      rows.push({ ...base, error: e instanceof Error ? e.message.slice(0, 200) : "unknown error" });
    }
  });
});
