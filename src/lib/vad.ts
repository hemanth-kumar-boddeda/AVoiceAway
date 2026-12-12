/**
 * Local voice-activity detection. It runs in the browser on the microphone's own loudness, so nothing is sent anywhere until a
 * finished utterance exists. It adapts to the room's noise, waits patiently through the natural pauses of slower speech,
 * and drops blips that are too short to be words.
 */
export type VadConfig = {
  /** Loudness (RMS, 0 to 1) a voice must beat, at the least. */
  minThreshold: number;
  /** How many times louder than the room's background a voice must be. */
  noiseMultiple: number;
  /** Voice must last this long before it counts as the start of speech. */
  onsetMs: number;
  /** Silence this long ends the utterance. Long on purpose: elderly speakers pause to think. */
  endSilenceMs: number;
  /** Less actual voice than this in total is noise, not an utterance. */
  minVoicedMs: number;
  /** An utterance never runs longer than this (the server accepts 30 s). */
  maxUtteranceMs: number;
  /** For a short endpoint only: once the speaker has paused this long and carried on, the rest of that utterance gets the longer silence. */
  patient?: { afterPauseMs: number; endSilenceMs: number };
  /** VOICE_STREAMING only: after this much silence a "tentative" event says the utterance MAY be over (the real end is still endSilenceMs). Unset = never. */
  tentativeMs?: number;
};

export const DEFAULT_VAD: VadConfig = { minThreshold: 0.015, noiseMultiple: 3, onsetMs: 120, endSilenceMs: 1600, minVoicedMs: 350, maxUtteranceMs: 25_000 };

export type VadEvent = "speech_start" | "speech_end" | "discard" | "tentative" | "resume" | null;

export type Vad = {
  /** Feed one measurement: the loudness of the last `dtMs` of audio. */
  step(rms: number, dtMs: number): VadEvent;
  /** Treat speech as already under way (used when the person interrupts). `voicedMs` is what was already heard. */
  forceSpeech(voicedMs?: number): void;
  /** Forget the current utterance and relearn the room (after the assistant has been speaking). */
  reset(): void;
  readonly speaking: boolean;
  readonly noiseFloor: number;
  /** The closing silence that ended the last utterance (0 when it was cut at the maximum length). */
  readonly endSilence: number;
};

export function createVad(partial: Partial<VadConfig> = {}): Vad {
  const cfg = { ...DEFAULT_VAD, ...partial };
  let floor = 0.008;
  let speaking = false;
  let onset = 0;
  let silence = 0;
  let voiced = 0;
  let elapsed = 0;
  let endAfter = cfg.endSilenceMs;
  let lastSilence = 0;
  let tentative = false;

  const begin = () => {
    tentative = false;
    speaking = true;
    endAfter = cfg.endSilenceMs;
    silence = 0;
    elapsed = onset;
    voiced = onset;
    onset = 0;
  };

  return {
    step(rms, dtMs) {
      const loud = rms > Math.max(cfg.minThreshold, floor * cfg.noiseMultiple);
      if (!speaking) {
        if (loud) {
          onset += dtMs;
          if (onset >= cfg.onsetMs) {
            begin();
            return "speech_start";
          }
        } else {
          onset = 0;
          floor = floor * 0.97 + rms * 0.03; // only learn the background from quiet moments
        }
        return null;
      }
      elapsed += dtMs;
      let resumed = false;
      if (loud) {
        if (tentative) ((tentative = false), (resumed = true));
        if (cfg.patient && silence >= cfg.patient.afterPauseMs) endAfter = Math.max(endAfter, cfg.patient.endSilenceMs);
        silence = 0;
        voiced += dtMs;
      } else silence += dtMs;
      if (silence >= endAfter || elapsed >= cfg.maxUtteranceMs) {
        const enough = voiced >= cfg.minVoicedMs;
        speaking = false;
        lastSilence = silence;
        onset = silence = voiced = elapsed = 0;
        return enough ? "speech_end" : "discard";
      }
      if (cfg.tentativeMs && !tentative && silence >= cfg.tentativeMs && voiced >= cfg.minVoicedMs) {
        tentative = true;
        return "tentative";
      }
      return resumed ? "resume" : null;
    },
    forceSpeech(voicedMs = cfg.onsetMs) {
      onset = voicedMs;
      begin();
    },
    reset() {
      speaking = false;
      onset = silence = voiced = elapsed = 0;
      floor = 0.008;
    },
    get speaking() {
      return speaking;
    },
    get noiseFloor() {
      return floor;
    },
    get endSilence() {
      return lastSilence;
    },
  };
}

const BARGE_FLOOR = 0.035; // quietest voice that can interrupt
const LEARN_MS = 400; // of audible reply, spent measuring how much of it leaks back into the microphone

/**
 * Is a person talking over the reply (or while it is being made)? Both levels are raw waveform RMS, so they compare like with
 * like. The first moments of each reply teach how much echo this phone leaks; a voice must then beat that echo. Syllable gaps
 * drain the count instead of clearing it. `play` is 0 while nothing is playing.
 */
export function createBargeDetector(holdMs: number) {
  let coupling = 0.3;
  let learned = 0;
  let peak = 0;
  let run = 0;
  let seen = 0;
  return {
    step(mic: number, play: number, dtMs: number): boolean {
      peak = Math.max(play, peak * 0.8); // the echo arrives a little after the sound
      if (play > 0.02 && learned < LEARN_MS) {
        learned += dtMs;
        seen = Math.max(seen, mic / peak);
        if (learned >= LEARN_MS) coupling = Math.min(0.4, seen);
        return false;
      }
      run = mic > Math.max(BARGE_FLOOR, peak * coupling * 1.7) ? run + dtMs : Math.max(0, run - dtMs);
      return run >= holdMs;
    },
    reset() {
      coupling = 0.3;
      learned = peak = run = seen = 0;
    },
    get run() {
      return run;
    },
  };
}

export type VoiceTuning = { fast: boolean; endSilenceMs: number; bargeHoldMs: number };
export const DEFAULT_TUNING: VoiceTuning = { fast: false, endSilenceMs: DEFAULT_VAD.endSilenceMs, bargeHoldMs: 300 };

/** VOICE_FAST=1 switches the experiment on. No faster threshold is chosen for you: each must be named, and be inside the range being tested. */
export function voiceTuning(env: Record<string, string | undefined>): VoiceTuning {
  if (env.VOICE_FAST?.trim() !== "1") return DEFAULT_TUNING;
  const within = (value: string | undefined, min: number, max: number, fallback: number) => {
    const n = Number(value?.trim() || NaN);
    return n >= min && n <= max ? n : fallback;
  };
  return {
    fast: true,
    endSilenceMs: within(env.VOICE_END_SILENCE_MS, 900, 2500, DEFAULT_TUNING.endSilenceMs),
    bargeHoldMs: within(env.VOICE_BARGE_HOLD_MS, 300, 600, DEFAULT_TUNING.bargeHoldMs),
  };
}
