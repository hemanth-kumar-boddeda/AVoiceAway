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
};

export const DEFAULT_VAD: VadConfig = { minThreshold: 0.015, noiseMultiple: 3, onsetMs: 120, endSilenceMs: 1600, minVoicedMs: 350, maxUtteranceMs: 25_000 };

export type VadEvent = "speech_start" | "speech_end" | "discard" | null;

export type Vad = {
  /** Feed one measurement: the loudness of the last `dtMs` of audio. */
  step(rms: number, dtMs: number): VadEvent;
  /** Treat speech as already under way (used when the person interrupts). */
  forceSpeech(): void;
  /** Forget the current utterance and relearn the room (after the assistant has been speaking). */
  reset(): void;
  readonly speaking: boolean;
  readonly noiseFloor: number;
};

export function createVad(partial: Partial<VadConfig> = {}): Vad {
  const cfg = { ...DEFAULT_VAD, ...partial };
  let floor = 0.008;
  let speaking = false;
  let onset = 0;
  let silence = 0;
  let voiced = 0;
  let elapsed = 0;

  const begin = () => {
    speaking = true;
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
      if (loud) {
        silence = 0;
        voiced += dtMs;
      } else silence += dtMs;
      if (silence >= cfg.endSilenceMs || elapsed >= cfg.maxUtteranceMs) {
        const enough = voiced >= cfg.minVoicedMs;
        speaking = false;
        onset = silence = voiced = elapsed = 0;
        return enough ? "speech_end" : "discard";
      }
      return null;
    },
    forceSpeech() {
      onset = cfg.onsetMs;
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
  };
}

/** True once `rms` has stayed above `threshold` for `holdMs` (used to tell a real interruption from a cough or an echo). */
export function createSustained(threshold: () => number, holdMs: number) {
  let run = 0;
  return {
    step(rms: number, dtMs: number) {
      run = rms > threshold() ? run + dtMs : 0;
      return run >= holdMs;
    },
    reset() {
      run = 0;
    },
  };
}
