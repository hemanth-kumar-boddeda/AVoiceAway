import { createBargeDetector, createVad, DEFAULT_TUNING, DEFAULT_VAD, type Vad } from "@/lib/vad";
import { encodeWav16kMono } from "@/lib/wav";

/**
 * A foreground hands-free listening session in the browser. After the person taps once (which the browser requires before it lets a
 * page use the microphone and play sound) the session keeps the microphone open ON THIS DEVICE, finds the end of each utterance with
 * local voice-activity detection, and hands over only finished utterances. Silence and room noise are never sent anywhere.
 * It works only while the page is open and in front: it cannot listen with the screen locked or the browser closed.
 */
/** `source` says what the levels were last measured from, written in the same animation frame as the numbers. */
export type AudioLevels = { rms: number; low: number; mid: number; high: number; bars: number[]; source?: "mic" | "playback" | "none" };
export const BAR_COUNT = 16;
// Waveform loudness (0..1) at which the bars start to rise, and how much louder they reach full height. DEFAULT_VAD.minThreshold
// (0.015) sits a quarter of the way up, so sound the detector would not treat as speech barely moves them.
export const BAR_GATE_FLOOR = DEFAULT_VAD.minThreshold - 0.005;
export const BAR_GATE_RANGE = 0.02;
export const emptyLevels = (): AudioLevels => ({ rms: 0, low: 0, mid: 0, high: 0, bars: new Array(BAR_COUNT).fill(0) });

/** Measures a real audio signal: loudness from the waveform, and low/mid/high bands plus 16 bars from the frequency spectrum. */
export class Meter {
  readonly analyser: AnalyserNode;
  private time: Uint8Array<ArrayBuffer>;
  private freq: Uint8Array<ArrayBuffer>;
  constructor(ctx: AudioContext) {
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.6;
    this.time = new Uint8Array(this.analyser.fftSize);
    this.freq = new Uint8Array(this.analyser.frequencyBinCount);
  }
  read(out: AudioLevels, sampleRate: number): AudioLevels {
    this.analyser.getByteTimeDomainData(this.time);
    let sum = 0;
    for (const v of this.time) sum += ((v - 128) / 128) ** 2;
    const raw = Math.sqrt(sum / this.time.length);
    out.rms = Math.min(1, raw * METER_GAIN);
    // The spectrum is in decibels, so faint room noise (far below what the voice detector counts as speech) would otherwise draw tall
    // bars. Scale the bars by the linear loudness, gated at the detector's own threshold, so they really settle in silence.
    const gate = Math.max(0, Math.min(1, (raw - BAR_GATE_FLOOR) / BAR_GATE_RANGE));
    this.analyser.getByteFrequencyData(this.freq);
    const hz = sampleRate / this.analyser.fftSize;
    const avg = (from: number, to: number) => {
      const a = Math.max(1, Math.floor(from / hz));
      const b = Math.max(a + 1, Math.min(this.freq.length, Math.ceil(to / hz)));
      let s = 0;
      for (let i = a; i < b; i++) s += this.freq[i];
      return s / (b - a) / 255;
    };
    out.low = avg(80, 300);
    out.mid = avg(300, 2000);
    out.high = avg(2000, 6000);
    // 16 bars, log-spaced from 80 Hz to 6 kHz
    for (let i = 0; i < BAR_COUNT; i++) {
      const f0 = 80 * (6000 / 80) ** (i / BAR_COUNT);
      const f1 = 80 * (6000 / 80) ** ((i + 1) / BAR_COUNT);
      out.bars[i] = avg(f0, f1) * gate;
    }
    return out;
  }
}

export type SessionMode = "listen" | "hold" | "barge";
export type MicHandlers = {
  onSpeechStart(): void;
  /** `speechEndAt` is the performance.now() time at which the voice stopped, before the wait that confirmed it. */
  onUtterance(wav: Uint8Array, speechEndAt: number): void;
  onDiscard(): void;
  /** VOICE_STREAMING: the utterance may be over (short silence). The real end, `onUtterance`, still needs the full silence; `onResume` says the person carried on. */
  onTentative?(wav: Uint8Array, speechEndAt: number): void;
  onResume?(): void;
  /** `onsetAt` is the performance.now() time at which the interrupting voice began. */
  onBargeIn(onsetAt: number): void;
  onIdle(): void;
};
export type MicOptions = { idleMs?: number; bargeHoldMs?: number; endSilenceMs?: number; fast?: boolean; /** VOICE_STREAMING: silence after which onTentative fires. */ tentativeMs?: number };

const METER_GAIN = 3; // AudioLevels.rms is the waveform loudness times this, for the pictures
export const QUIET_MS = 20_000; // this long with nobody speaking is "quiet"
const PREROLL_MS = 700;
const KEEP_TAIL_MS = 300; // of the closing silence, so the last word is never clipped

export class MicSession {
  readonly ctx: AudioContext;
  readonly mic: Meter;
  playback: Meter | null = null;
  private stream: MediaStream;
  private proc: ScriptProcessorNode;
  private nodes: AudioNode[] = [];
  private mode: SessionMode = "hold";
  private vad: Vad;
  private barge: ReturnType<typeof createBargeDetector>;
  private ring: Float32Array[] = [];
  private utter: Float32Array[] = [];
  private idleFor = 0;
  private idleFired = false;
  private playLevel = 0;
  private closed = false;

  private constructor(ctx: AudioContext, stream: MediaStream, private h: MicHandlers, private opts: Required<Omit<MicOptions, "tentativeMs">> & { tentativeMs?: number }) {
    this.ctx = ctx;
    this.stream = stream;
    // A short endpoint (fast mode) turns patient for a speaker who pauses mid-sentence.
    const patient = opts.fast && opts.endSilenceMs < DEFAULT_VAD.endSilenceMs ? { afterPauseMs: 500, endSilenceMs: DEFAULT_VAD.endSilenceMs } : undefined;
    this.vad = createVad({ endSilenceMs: opts.endSilenceMs, patient, tentativeMs: opts.tentativeMs });
    this.barge = createBargeDetector(opts.bargeHoldMs);
    const src = ctx.createMediaStreamSource(stream);
    this.mic = new Meter(ctx);
    src.connect(this.mic.analyser);
    this.proc = ctx.createScriptProcessor(4096, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0; // the processor must be wired to an output to run in some browsers; it makes no sound
    src.connect(this.proc);
    this.proc.connect(mute);
    mute.connect(ctx.destination);
    this.nodes = [src, this.proc, mute];
    this.proc.onaudioprocess = (e) => this.onChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
  }

  /** Must be called from a tap: that is what lets the browser start audio. Throws the browser's own error if the microphone is refused. */
  static async open(h: MicHandlers, opts: MicOptions = {}): Promise<MicSession> {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    await ctx.resume().catch(() => undefined);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      return new MicSession(ctx, stream, h, { idleMs: opts.idleMs ?? QUIET_MS, bargeHoldMs: opts.bargeHoldMs ?? DEFAULT_TUNING.bargeHoldMs, endSilenceMs: opts.endSilenceMs ?? DEFAULT_VAD.endSilenceMs, fast: opts.fast ?? false, tentativeMs: opts.tentativeMs });
    } catch (e) {
      void ctx.close().catch(() => undefined);
      throw e;
    }
  }

  /** Routes the reply audio through the same audio graph so the orb can measure what is really being played. Returns false if the browser refuses. */
  attachPlayback(audio: HTMLAudioElement): boolean {
    if (this.playback) return true;
    try {
      const node = this.ctx.createMediaElementSource(audio);
      const meter = new Meter(this.ctx);
      node.connect(meter.analyser);
      meter.analyser.connect(this.ctx.destination);
      this.playback = meter;
      return true;
    } catch {
      return false;
    }
  }

  /** `meterRms` is the playback meter's picture level; the detector compares it with the microphone in the same raw units. */
  setPlaybackLevel(meterRms: number) {
    this.playLevel = meterRms / METER_GAIN;
  }

  /** listen = find utterances; hold = ignore everything (thinking); barge = only watch for the person talking over the reply. */
  setMode(mode: SessionMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.utter = [];
    this.barge.reset();
    this.playLevel = 0; // nothing is playing until the next measurement says so
    if (mode !== "barge") this.ring = [];
    if (mode === "listen") {
      this.vad.reset();
      this.idleFor = 0;
      this.idleFired = false;
    }
  }

  get listening() {
    return this.mode === "listen";
  }

  private onChunk(chunk: Float32Array) {
    if (this.closed || this.mode === "hold") return;
    const dt = (chunk.length / this.ctx.sampleRate) * 1000;
    let sum = 0;
    for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
    const rms = Math.sqrt(sum / chunk.length);

    if (this.mode === "barge") {
      this.keepRing(chunk);
      if (this.barge.step(rms, this.playLevel, dt)) {
        const onsetAt = performance.now() - this.barge.run;
        this.mode = "listen";
        this.utter = this.ring;
        this.ring = [];
        this.vad.reset();
        this.vad.forceSpeech(this.opts.bargeHoldMs); // an interruption is never thrown away as a blip
        this.idleFor = 0;
        this.h.onBargeIn(onsetAt);
      }
      return;
    }

    if (this.vad.speaking) this.utter.push(chunk);
    else this.keepRing(chunk);
    const ev = this.vad.step(rms, dt);
    if (ev === "speech_start") {
      this.utter = this.ring;
      this.ring = [];
      this.idleFor = 0;
      this.h.onSpeechStart();
    } else if (ev === "tentative") {
      this.h.onTentative?.(this.wavOf(this.utter, this.opts.tentativeMs ?? 0), performance.now() - (this.opts.tentativeMs ?? 0));
    } else if (ev === "resume") {
      this.h.onResume?.();
    } else if (ev === "speech_end") {
      this.finish();
    } else if (ev === "discard") {
      this.utter = [];
      this.h.onDiscard();
    } else if (!this.vad.speaking) {
      this.idleFor += dt;
      if (this.idleFor >= this.opts.idleMs && !this.idleFired) {
        this.idleFired = true;
        this.h.onIdle();
      }
    }
  }

  private keepRing(chunk: Float32Array) {
    this.ring.push(chunk);
    const chunkMs = (chunk.length / this.ctx.sampleRate) * 1000;
    while (this.ring.length > 1 && (this.ring.length - 1) * chunkMs >= PREROLL_MS) this.ring.shift();
  }

  /** The utterance as a WAV with most of the closing `silence` dropped (it is the wait for the end of speech, not part of what was said). */
  private wavOf(chunks: Float32Array[], silence: number): Uint8Array {
    const chunkMs = chunks.length ? (chunks[0].length / this.ctx.sampleRate) * 1000 : 0;
    let drop = Math.floor(Math.max(0, silence - KEEP_TAIL_MS) / (chunkMs || 1));
    drop = Math.min(drop, Math.max(0, chunks.length - 1));
    const kept = chunks.slice(0, chunks.length - drop);
    const total = kept.reduce((n, c) => n + c.length, 0);
    const all = new Float32Array(total);
    let at = 0;
    for (const c of kept) {
      all.set(c, at);
      at += c.length;
    }
    return encodeWav16kMono(all, this.ctx.sampleRate);
  }

  private finish() {
    const silence = this.vad.endSilence;
    const speechEndAt = performance.now() - silence;
    const chunks = this.utter;
    this.utter = [];
    this.h.onUtterance(this.wavOf(chunks, silence), speechEndAt);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.proc.onaudioprocess = null;
    this.stream.getTracks().forEach((t) => t.stop());
    this.nodes.forEach((n) => n.disconnect());
    void this.ctx.close().catch(() => undefined);
    this.ring = [];
    this.utter = [];
  }
}
