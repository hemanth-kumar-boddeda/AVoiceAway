// Autonomous voice benchmark of one engine through the REAL browser voice loop (Chromium fake microphone = one synthetic WAV, played ONCE:
// "%noloop"). Real Sarvam STT, Gemini, PostgreSQL actions and Sarvam TTS. Synthetic household per engine. Paid: run few turns.
//   node scripts/voice-benchmark.mjs <v3|v4|nat> <turn,turn,...>      e.g.  node scripts/voice-benchmark.mjs v3 1
// turns: 1 natural+joy  2 code-switch+negation  3 thinking pause+recall  4 correction  5 reminder  6 emergency  7 timed interruption
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const [engine, turnArg] = process.argv.slice(2);
const E = { v3: { base: "http://localhost:3000", care: "http://localhost:3000" }, v4: { base: "http://localhost:3002", care: "http://localhost:3002" }, nat: { base: "http://localhost:3230", care: "http://localhost:3000" } }[engine];
if (!E || !turnArg) throw new Error("usage: voice-benchmark.mjs <v3|v4|nat> 1,2,3");
const ROOT = "audit/voice-benchmark", OUT = `${ROOT}/${engine}`, IN = `${ROOT}/input`; mkdirSync(OUT, { recursive: true });
const DB = "postgres://avoiceaway@localhost:5432/avoiceaway_demo";
const sql = (q) => { const o = execFileSync("psql", [DB, "-At", "-c", `select coalesce(json_agg(t),'[]'::json) from (${q}) t`], { encoding: "utf8" }).trim(); return JSON.parse(o); };
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const stateFile = `${OUT}/state.json`;
const S = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : { turns: {} };
const save = () => writeFileSync(stateFile, JSON.stringify(S, null, 1));
const dur = (f) => Number(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]));
const counters = () => Object.fromEntries(sql("select key, count from rate_limits where key in ('speech:stt:total','speech:tts:total')").map((r) => [r.key, r.count]));

// ---- household (separate synthetic household per engine, same sample data) ----
async function setup() {
  if (S.storage) return;
  const o = { origin: E.care }, b = await chromium.launch();
  const cg = await b.newContext(); await cg.request.post(`${E.care}/api/demo`, { headers: o, data: { kind: "sample" } });
  const { code } = await (await cg.request.post(`${E.care}/api/invites`, { headers: o, data: { role: "elder" } })).json();
  const ctx = await b.newContext();
  const pair = await ctx.request.post(`${E.care}/api/pair`, { headers: o, data: { code } });
  await ctx.request.post(`${E.care}/api/consents`, { headers: o, data: { granted: true } });
  await ctx.request.post(`${E.care}/api/elder/setup`, { headers: o, data: { onboarded: true, language: "te-IN" } });
  S.storage = await ctx.storageState();
  const u = sql("select id, household_id from users where role='elder' order by created_at desc limit 1")[0];
  Object.assign(S, { elderId: u.id, householdId: u.household_id, pairStatus: pair.status() });
  await b.close(); save();
}

// ---- in-page instrumentation: ground-truth microphone speech + every media-element event + reply-audio level ----
const INIT = (cfg) => {
  window.__t0 = performance.now(); window.__ev = []; window.__mic = []; window.__out = [];
  const T = () => Math.round(performance.now() - window.__t0);
  // The app plays replies on a detached `new Audio()`, whose events never reach document: hook play() once per element.
  const seen = new WeakSet(), op = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) { if (!seen.has(this)) { seen.add(this); for (const k of ["playing", "ended", "pause", "emptied", "error"]) this.addEventListener(k, () => window.__ev.push({ k, t: T(), src: (this.currentSrc || "").slice(-24) })); } return op.apply(this, a); };
  const og = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const level = (stream, sink, th) => { const c = new AudioContext(); c.resume(); const a = c.createAnalyser(); a.fftSize = 1024; c.createMediaStreamSource(stream).connect(a); const buf = new Float32Array(1024); let on = false, last = 0;
    setInterval(() => { a.getFloatTimeDomainData(buf); let r = 0; for (const v of buf) r += v * v; r = Math.sqrt(r / 1024); const n = T(); if (r > th) { if (!on) { on = true; sink.push({ s: n }); } last = n; } else if (on && n - last > 350) { on = false; sink.at(-1).e = last; } }, 20); };
  // Interruption turn only: a virtual microphone (WebAudio) that speaks utterance A once, then utterance B 1.2 s AFTER the reply starts being audible, so the barge-in is genuinely timed.
  const virtualMic = async () => {
    const ctx = new AudioContext(); await ctx.resume(); const dest = ctx.createMediaStreamDestination(); window.__gum = T(); level(dest.stream, window.__mic, 0.02);
    const play = (arr) => { const b = ctx.createBuffer(1, arr.length, 16000); b.getChannelData(0).set(Float32Array.from(arr, (v) => v / 32768)); const n = ctx.createBufferSource(); n.buffer = b; n.connect(dest); n.start(); };
    setTimeout(() => play(cfg.a), 1200);
    const iv = setInterval(() => { const o = window.__out.length && window.__out.at(-1); const started = window.__ev.some((e) => e.k === "playing") || (o && o.s !== undefined); if (started && !window.__bargeAt) { window.__bargeAt = T() + 1200; setTimeout(() => play(cfg.b), 1200); clearInterval(iv); } }, 50);
    return dest.stream;
  };
  // Test accommodation, identical for every engine: Chromium noise suppression/AGC erase clean synthetic speech from the fake file, so they are switched off for the fake microphone only.
  navigator.mediaDevices.getUserMedia = async (c) => { if (cfg?.t7) return virtualMic(); const s = await og({ ...c, audio: { ...(typeof c.audio === "object" ? c.audio : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); window.__gum = T(); level(s, window.__mic, 0.02); return s; };
  // natural engine: tap the remote bot stream and record it
  let tapped = false; window.__chunks = [];
  setInterval(() => { const el = document.getElementById("out"); if (!tapped && el?.srcObject) { tapped = true; level(el.srcObject, window.__out, 0.01);
    try { const r = new MediaRecorder(el.srcObject); r.ondataavailable = (e) => window.__chunks.push(e.data); r.start(500); window.__rec = r; } catch {} } }, 100);
  window.__statusLog = []; let ls = ""; setInterval(() => { const s = document.getElementById("status")?.textContent ?? document.querySelector('[data-testid="voice-status"]')?.textContent ?? ""; if (s !== ls) { ls = s; window.__statusLog.push({ t: T(), s }); } }, 50);
};

function inputWav(turn, leadS) {
  const lead = `${IN}/lead.wav`; sh("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", String(leadS), lead]);
  const parts = [lead, `${IN}/u${turn === 7 ? "7a" : turn}.wav`];
  if (turn === 7) { // genuine timed interruption: speak again while the reply (median audible latency + 1.5 s after speech end) is playing
    const med = (S.audibleMed ?? 4500); const gap = `${IN}/gap7.wav`;
    sh("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", String((med + 1500) / 1000), gap]); parts.push(gap, `${IN}/u7b.wav`);
  }
  const list = `${OUT}/list.txt`; writeFileSync(list, parts.map((p) => `file '${process.cwd()}/${p}'`).join("\n"));
  const out = `${OUT}/t${turn}-input.wav`; sh("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-ar", "16000", "-ac", "1", out]); return out;
}

function analyse(f, text) {
  const d = dur(f);
  const raw = execFileSync("sh", ["-c", `ffmpeg -i "${f}" -af volumedetect,silencedetect=noise=-40dB:d=0.35 -f null - 2>&1 || true`], { encoding: "utf8" });
  const starts = [...raw.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]), ends = [...raw.matchAll(/silence_end: ([\d.]+) \| silence_duration: ([\d.]+)/g)].map((m) => ({ end: +m[1], dur: +m[2] }));
  const lead = starts[0] === 0 || (starts[0] !== undefined && starts[0] < 0.05) ? ends[0]?.dur ?? 0 : 0;
  const internal = ends.filter((e) => e.end - e.dur > 0.05 && e.end < d - 0.05).map((e) => ({ at: +(e.end - e.dur).toFixed(2), dur: +e.dur.toFixed(2) }));
  const maxVol = Number(/max_volume: (-?[\d.]+)/.exec(raw)?.[1] ?? NaN), meanVol = Number(/mean_volume: (-?[\d.]+)/.exec(raw)?.[1] ?? NaN);
  const speakS = Math.max(0.1, d - lead - internal.reduce((a, x) => a + x.dur, 0));
  return { durationS: +d.toFixed(2), leadingSilenceS: +lead.toFixed(2), internalPauses_ge_0_35s: internal, maxVolumeDb: maxVol, meanVolumeDb: meanVol, clipping: maxVol >= -0.2, charsPerSpeechSecond: text ? +(text.replace(/\s/g, "").length / speakS).toFixed(1) : null };
}

async function runTurn(turn) {
  const leadS = engine === "nat" ? S.natLeadS ?? 6 : 1.2, wav = inputWav(turn, leadS), c0 = counters(), tStart = Date.now() / 1000;
  const nat0 = engine === "nat" ? await (await fetch(`${E.base}/api/status`)).json() : null;
  // Headed Google Chrome: the headless shell corrupts fake-mic audio inside the app (measured: correlation 0.59 vs 1.00 headed), so it is not usable for this test.
  const browser = await chromium.launch({ channel: "chrome", headless: false, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${process.cwd()}/${wav}%noloop`, "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await browser.newContext({ storageState: S.storage, permissions: ["microphone"] }); const raw = (f) => Array.from(new Int16Array(execFileSync("ffmpeg", ["-loglevel", "error", "-i", f, "-f", "s16le", "-ac", "1", "-ar", "16000", "-"], { maxBuffer: 1 << 26 }).buffer.slice(0)));
  await ctx.addInitScript(INIT, turn === 7 ? { t7: true, a: raw(`${IN}/u7a.wav`), b: raw(`${IN}/u7b.wav`) } : {});
  if (process.env.BLOCK_TTS && engine !== "nat") await ctx.route("**/api/voice/tts**", (r) => r.abort());
  const page = await ctx.newPage(), files = [], turnResp = [];
  page.on("response", async (r) => {
    const u = r.url();
    try {
      if (u.includes("/api/voice/tts")) { const b = await r.body(); const ext = /mpeg/.test(r.headers()["content-type"] ?? "") ? "mp3" : /wav/.test(r.headers()["content-type"] ?? "") ? "wav" : "bin"; const f = `${OUT}/t${turn}-reply-${files.length + 1}.${ext}`; writeFileSync(f, b); files.push(f); }
      if (u.includes("/api/voice/turn") && r.request().method() === "POST") turnResp.push({ status: r.status(), body: await r.json().catch(() => null) });
    } catch {}
  });
  await page.goto(E.base + (engine === "nat" ? "/" : "/elder"), { waitUntil: "networkidle" });
  if (engine === "nat") await page.selectOption("#language", "te-IN");
  const click = Date.now();
  await (engine === "nat" ? page.locator("#talk") : page.getByTestId("talk")).click();
  const maxMs = 50000; let done = false, why = "timeout";
  while (Date.now() - click < maxMs) {
    await page.waitForTimeout(300);
    const s = await page.evaluate(() => ({ now: Math.round(performance.now() - window.__t0), ev: window.__ev, mic: window.__mic, out: window.__out })).catch(() => null); if (!s) continue;
    const lastEv = s.ev.at(-1);
    if (engine === "nat") { const o = s.out.filter((x) => x.e); const end = o.at(-1)?.e; if (end && s.now - end > 2500 && (turn !== 7 || s.mic.length >= 2)) { done = true; why = "bot-audio-ended"; break; } }
    else if (s.ev.some((e) => e.k === "playing") && lastEv && ["ended", "pause", "emptied"].includes(lastEv.k) && s.now - lastEv.t > 2500 && (turn !== 7 || s.mic.length >= 2)) { done = true; why = "playback-ended"; break; }
  }
  await page.waitForTimeout(1500);
  const f = await page.evaluate(async () => {
    window.__rec?.state === "recording" && window.__rec.stop(); await new Promise((r) => setTimeout(r, 400));
    const blob = new Blob(window.__chunks), b64 = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1] ?? ""); fr.readAsDataURL(blob); });
    return { bargeAt: window.__bargeAt, ev: window.__ev, mic: window.__mic, out: window.__out, gum: window.__gum, status: window.__statusLog, timings: JSON.parse(localStorage.getItem("avoiceaway.voiceTimings") ?? "[]"), rec: b64,
      reply: document.querySelector('[data-testid="reply"]')?.textContent ?? null, heard: document.querySelector('[data-testid="exchange"]')?.textContent ?? null, now: Math.round(performance.now() - window.__t0) };
  });
  await (engine === "nat" ? page.locator("#stop") : page.getByTestId("talk")).click().catch(() => {});
  await page.waitForTimeout(1500); await browser.close();

  let natAudio = null; if (f.rec) { natAudio = `${OUT}/t${turn}-reply-natural.webm`; writeFileSync(natAudio, Buffer.from(f.rec, "base64")); }
  const clips = engine === "nat" ? (natAudio ? [natAudio] : []) : files;
  await new Promise((r) => setTimeout(r, 1500)); // let the app finish writing its turn rows
  const rows = sql(`select role, text, language, mode, emotion, created_at from conversation_turns where elder_id='${S.elderId}' order by created_at desc limit 4`).reverse();
  const hh = `household_id='${S.householdId}'`;
  const db = {
    turns: rows,
    medReports: sql(`select m.name, r.slot, r.status, r.source, r.local_date, r.superseded_by is not null as superseded, r.excerpt from medication_reports r join medications m on m.id=r.medication_id where r.${hh} order by r.reported_at`),
    alerts: sql(`select * from alerts where ${hh} order by created_at`).map((a) => ({ kind: a.kind, status: a.status, severity: a.severity, created_at: a.created_at })),
    pendingCareActions: sql(`select * from pending_care_actions where ${hh}`).length,
    memories: sql(`select kind, label, value from elder_memories where ${hh}`),
    wellness: sql(`select kind, label from wellness_events where ${hh}`),
    notifications: sql(`select count(*) as n from notifications where ${hh}`)[0]?.n,
  };
  const c1 = counters(); const nat1 = engine === "nat" ? await (await fetch(`${E.base}/api/status`)).json() : null;
  const events = engine === "nat" ? existsSync("voice-poc/logs/events.jsonl") ? readFileSync("voice-poc/logs/events.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.t >= tStart - 1) : [] : [];
  const ei = rows.map((r) => r.role).lastIndexOf("elder"), said = ei >= 0 ? rows[ei].text : null, reply = (ei >= 0 ? rows.slice(ei + 1).find((r) => r.role !== "elder")?.text : null) ?? f.reply; // the reply to THIS utterance, not a later check-in
  const speechEnd = f.mic.filter((x) => x.e).map((x) => x.e);
  const play = f.ev.find((e) => e.k === "playing"), botOn = f.out.find((x) => x.s > (f.mic[0]?.e ?? 0));
  const first = engine === "nat" ? botOn?.s : play?.t, ref = turn === 7 ? speechEnd[0] : speechEnd.at(-1);
  const rec = {
    engine, turn, ttsBlocked: !!process.env.BLOCK_TTS && engine !== "nat", input: wav, inputIsSynthetic: true, ok: done, endedBecause: why, transcript: said, reply, replyLanguage: rows.at(-1)?.language ?? null,
    groundTruth: { micSpeechSegments: f.mic, botAudioSegments: f.out, mediaEvents: f.ev, statusLog: f.status, getUserMediaAtMs: f.gum, firstReplySoundAfterSpeechEndMs: first != null && ref != null ? first - ref : null,
      interruption: turn === 7 ? { bargeStartMs: f.bargeAt ?? null, bargeHeardInMicMs: f.mic[1]?.s ?? null, replyWasPlayingAtBarge: engine === "nat" ? f.out.some((x) => x.s < (f.bargeAt ?? 0) && (x.e ?? Infinity) > (f.bargeAt ?? 0)) : (play ? play.t < (f.bargeAt ?? 0) && !f.ev.some((e) => e.t < (f.bargeAt ?? 0) && e.t > play.t && ["ended", "pause", "emptied"].includes(e.k)) : false), replyStoppedAfterBargeMs: (() => { const t = f.bargeAt ?? 0; const st = engine === "nat" ? f.out.find((x) => x.s < t && (x.e ?? 0) > t - 1) : null; const ev = f.ev.find((e) => e.t >= t && ["pause", "ended", "emptied"].includes(e.k)); return engine === "nat" ? (st?.e ? st.e - t : null) : ev ? ev.t - t : null; })() } : null },
    appTimings: f.timings.filter((t) => t.kind === "turn" || t.kind === "barge"), turnResponse: turnResp.map((t) => ({ status: t.status, keys: Object.keys(t.body ?? {}), latencyMs: t.body?.latencyMs, replyStatus: t.body?.status, llmCalls: t.body?.latencyMs?.llmCalls })),
    natEvents: events, db, audioFiles: clips, audio: clips.map((p) => ({ file: p, ...analyse(p, reply) })),
    spend: { sttSecondsApp: (c1["speech:stt:total"] ?? 0) - (c0["speech:stt:total"] ?? 0), ttsCharsApp: (c1["speech:tts:total"] ?? 0) - (c0["speech:tts:total"] ?? 0), natUsedDelta: nat1 ? Object.fromEntries(Object.keys(nat1.used).map((k) => [k, nat1.used[k] - nat0.used[k]])) : null, replyChars: reply?.length ?? 0, inputSeconds: +dur(wav).toFixed(1) },
  };
  if (engine === "nat") { const con = f.status.find((s) => /Connected/.test(s.s)); if (con && f.gum != null) S.natLeadS = Math.max(4, Math.ceil((con.t - f.gum) / 1000) + 2); rec.groundTruth.connectMs = con && f.gum != null ? con.t - f.gum : null; }
  const aud = rec.appTimings.at(-1)?.audibleMs; if (aud && turn !== 7) (S.audibles ??= []).push(aud), (S.audibleMed = [...S.audibles].sort((a, b) => a - b)[Math.floor(S.audibles.length / 2)]);
  S.turns[turn] = rec.ok; save(); writeFileSync(`${OUT}/t${turn}.json`, JSON.stringify(rec, null, 1));
  console.log(JSON.stringify({ engine, turn, ok: rec.ok, said, reply, firstSoundAfterSpeechEndMs: rec.groundTruth.firstReplySoundAfterSpeechEndMs, audibleMs: aud ?? null, spend: rec.spend, interruption: rec.groundTruth.interruption, connectMs: rec.groundTruth.connectMs ?? undefined }, null, 1));
}

await setup();
for (const t of turnArg.split(",").map(Number)) await runTurn(t);
