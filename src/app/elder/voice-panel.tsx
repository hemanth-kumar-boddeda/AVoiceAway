"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { encodeWav16kMono } from "@/lib/wav";
import { Orb } from "../ui/orb";

type Phase = "idle" | "listening" | "thinking" | "speaking";
type Exchange = { transcript: string; reply: string; language: string; replyLanguage: string; fixedGuidance: boolean };
type Pending = { key: string; body: BodyInit; headers?: Record<string, string> };

const MAX_RECORD_MS = 28_000; // the server rejects recordings over 30 s
const START_TIMEOUT_MS = 10_000; // no sound this long after asking: treat the stream as failed and fetch the whole clip
// A silent clip played inside the tap. Browsers (iOS Safari especially) only let a page play sound that a tap "unlocked".
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

function errorMessage(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "SecurityError") return "The microphone is blocked. Allow it in your browser settings, or type your message below.";
    if (err.name === "NotFoundError" || err.name === "OverconstrainedError") return "No microphone was found. You can type your message below.";
    if (err.name === "NotReadableError") return "The microphone is being used by another app.";
  }
  return err instanceof Error ? err.message : "Something went wrong.";
}

async function apiMessage(res: Response): Promise<string> {
  const json = await res.json().catch(() => null);
  return json?.error?.message ?? `Request failed (${res.status}).`;
}

async function decodeToWav(blob: Blob): Promise<Uint8Array> {
  const ctx = new AudioContext();
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
    const mono = new Float32Array(audio.length);
    for (let c = 0; c < audio.numberOfChannels; c++) {
      const data = audio.getChannelData(c);
      for (let i = 0; i < mono.length; i++) mono[i] += data[i] / audio.numberOfChannels;
    }
    return encodeWav16kMono(mono, audio.sampleRate);
  } finally {
    void ctx.close();
  }
}

export function VoicePanel({ micAvailable, textAvailable, missing }: { micAvailable: boolean; textAvailable: boolean; missing: string[] }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [exchange, setExchange] = useState<Exchange | null>(null);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [text, setText] = useState("");

  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abort = useRef<AbortController | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const lastTurn = useRef<string | null>(null);
  const [canReplay, setCanReplay] = useState(false);
  const discard = useRef(false);

  // Real microphone level (0 to 1) for the orb, read from the same stream that is being recorded.
  const level = useRef(0);
  const meter = useRef<{ ctx: AudioContext; raf: number } | null>(null);

  const stopMeter = useCallback(() => {
    if (meter.current) {
      cancelAnimationFrame(meter.current.raf);
      void meter.current.ctx.close().catch(() => undefined);
      meter.current = null;
    }
    level.current = 0;
  }, []);

  const startMeter = useCallback(
    (media: MediaStream) => {
      stopMeter();
      try {
        const ctx = new AudioContext();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(media).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const m = { ctx, raf: 0 };
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (const v of data) sum += ((v - 128) / 128) ** 2;
          level.current = Math.min(1, Math.sqrt(sum / data.length) * 4);
          m.raf = requestAnimationFrame(tick);
        };
        m.raf = requestAnimationFrame(tick);
        meter.current = m;
      } catch {
        /* no level meter: the orb still shows "listening" */
      }
    },
    [stopMeter],
  );

  const releaseMic = useCallback(() => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    stopMeter();
  }, [stopMeter]);

  // One audio element for the whole visit, unlocked by the first tap, so later replies are allowed to play on every browser.
  const audioElement = useCallback(() => {
    if (!player.current) {
      const a = new Audio();
      a.preload = "auto";
      player.current = a;
    }
    return player.current;
  }, []);

  const unlockAudio = useCallback(() => {
    const a = audioElement();
    if (a.paused && !a.src) {
      a.src = SILENCE;
      void a.play().catch(() => undefined);
    }
  }, [audioElement]);

  const stopPlayback = useCallback(() => {
    const audio = player.current;
    if (audio) {
      audio.pause();
      if (audio.src.startsWith("blob:")) URL.revokeObjectURL(audio.src);
      // Dropping the source also closes a streaming download that is still in progress.
      audio.onplaying = audio.onended = audio.onerror = null;
      audio.removeAttribute("src");
      audio.load();
    }
  }, []);

  useEffect(
    () => () => {
      discard.current = true;
      abort.current?.abort();
      if (recorder.current?.state === "recording") recorder.current.stop();
      releaseMic();
      stopPlayback();
    },
    [releaseMic, stopPlayback],
  );

  // Plays an audio source to the end (or until cancelled). `url` may be a streaming endpoint: playback begins as soon
  // as the first bytes arrive, about a quarter of a second after the request, instead of after the whole clip.
  const playUrl = useCallback(async (url: string, signal: AbortSignal) => {
    const audio = audioElement();
    audio.pause();
    await new Promise<void>((resolve, reject) => {
      const giveUp = setTimeout(() => reject(new Error("The reply took too long to start.")), START_TIMEOUT_MS);
      const done = () => clearTimeout(giveUp);
      audio.onplaying = () => {
        done();
        setPhase("speaking");
      };
      audio.onended = () => {
        done();
        resolve();
      };
      audio.onerror = () => {
        done();
        reject(new Error("The reply could not be played."));
      };
      signal.addEventListener("abort", () => (done(), resolve()), { once: true });
      audio.src = url;
      audio.play().catch((e) => (done(), reject(e)));
    });
  }, [audioElement]);

  const speak = useCallback(
    async (turnId: string, signal: AbortSignal, emergency?: { text: string; lang: string }) => {
      setSpeechNote(null);
      lastTurn.current = turnId;
      setCanReplay(true);
      const base = `/api/voice/tts?turn=${encodeURIComponent(turnId)}`;
      try {
        try {
          await playUrl(base, signal);
        } catch {
          if (signal.aborted) return;
          // Streaming failed (an error response, or a browser that cannot play a stream): ask for the whole file, which
          // also tells us the server's real reason if there was one.
          stopPlayback();
          const res = await fetch(`${base}&format=wav`, { signal });
          if (!res.ok) throw new Error(await apiMessage(res));
          const blobUrl = URL.createObjectURL(await res.blob());
          try {
            await playUrl(blobUrl, signal);
          } finally {
            URL.revokeObjectURL(blobUrl);
          }
        }
      } catch (err) {
        // Emergency guidance must never be silent: if the voice service failed, this device's own speech engine reads the same fixed words.
        if (!signal.aborted && emergency && typeof window !== "undefined" && "speechSynthesis" in window) {
          const u = new SpeechSynthesisUtterance(emergency.text);
          u.lang = emergency.lang;
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(u);
          setSpeechNote("The voice service did not answer, so your phone is reading this safety guidance aloud. The red Call 112 button is below.");
        } else if (!signal.aborted) setSpeechNote(err instanceof DOMException && err.name === "NotAllowedError" ? "Your browser did not let the reply play by itself. Tap Play again to hear it." : `Saathi could not speak this reply: ${errorMessage(err)}`);
      } finally {
        stopPlayback();
      }
    },
    [playUrl, stopPlayback],
  );

  const send = useCallback(
    async (job: Pending) => {
      setPending(job);
      setError(null);
      setPhase("thinking");
      const ctrl = new AbortController();
      abort.current = ctrl;
      try {
        const res = await fetch("/api/voice/turn", { method: "POST", body: job.body, headers: { "idempotency-key": job.key, ...job.headers }, signal: ctrl.signal });
        if (!res.ok) throw new Error(await apiMessage(res));
        const data = await res.json();
        setPending(null);
        if (data.status === "no_speech") {
          setError(data.message);
          setPhase("idle");
          return;
        }
        setExchange({ transcript: data.transcript, reply: data.reply, language: data.language, replyLanguage: data.replyLanguage ?? data.language, fixedGuidance: data.guidance === "fixed" });
        if (micAvailable) await speak(data.turnId, ctrl.signal, data.guidance === "fixed" ? { text: data.reply, lang: data.replyLanguage ?? data.language } : undefined);
      } catch (err) {
        if (!ctrl.signal.aborted) setError(errorMessage(err));
        else setPending(null);
      } finally {
        if (abort.current === ctrl) abort.current = null;
        setPhase("idle");
      }
    },
    [micAvailable, speak],
  );

  const finishRecording = useCallback(async () => {
    const parts = chunks.current;
    chunks.current = [];
    releaseMic();
    if (discard.current || parts.length === 0) {
      discard.current = false;
      setPhase("idle");
      return;
    }
    setPhase("thinking");
    try {
      const wav = await decodeToWav(new Blob(parts, { type: parts[0].type }));
      const form = new FormData();
      form.append("audio", new Blob([wav as BlobPart], { type: "audio/wav" }), "speech.wav");
      await send({ key: crypto.randomUUID(), body: form });
    } catch (err) {
      setError(`Could not read the recording: ${errorMessage(err)}`);
      setPhase("idle");
    }
  }, [releaseMic, send]);

  async function startRecording() {
    unlockAudio();
    setError(null);
    setSpeechNote(null);
    setPending(null);
    stopPlayback();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser cannot record audio. You can type your message below.");
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      stream.current = media;
      startMeter(media);
      const rec = new MediaRecorder(media);
      recorder.current = rec;
      chunks.current = [];
      discard.current = false;
      rec.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data);
      rec.onstop = () => void finishRecording();
      rec.start();
      stopTimer.current = setTimeout(() => rec.state === "recording" && rec.stop(), MAX_RECORD_MS);
      setPhase("listening");
    } catch (err) {
      releaseMic();
      setError(errorMessage(err));
      setPhase("idle");
    }
  }

  async function replay() {
    const turn = lastTurn.current;
    if (!turn || phase !== "idle") return;
    unlockAudio();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setPhase("thinking");
    try {
      await speak(turn, ctrl.signal);
    } finally {
      if (abort.current === ctrl) abort.current = null;
      setPhase("idle");
    }
  }

  function cancel() {
    discard.current = true;
    abort.current?.abort();
    if (recorder.current?.state === "recording") recorder.current.stop();
    else discard.current = false;
    releaseMic();
    stopPlayback();
    setPhase("idle");
  }

  function onTalk() {
    if (phase === "idle") void startRecording();
    else if (phase === "listening") recorder.current?.stop();
    else if (phase === "speaking") cancel();
  }

  const talkLabel = { idle: "Talk", listening: "Tap to send", thinking: "Thinking…", speaking: "Stop" }[phase];
  const status = {
    idle: micAvailable ? "Tap Talk and speak in Telugu, Hindi or English." : `Voice needs ${missing.join(" and ")}.`,
    listening: "Listening… tap again when you finish.",
    thinking: "Saathi is thinking…",
    speaking: "Saathi is speaking.",
  }[phase];
  const busy = phase !== "idle";

  return (
    <section className="flex flex-col items-center gap-3 text-center" aria-labelledby="voice-heading">
      <h2 id="voice-heading" className="sr-only">Talk to Saathi</h2>
      <button
        type="button"
        onClick={onTalk}
        disabled={!micAvailable || phase === "thinking"}
        aria-pressed={phase === "listening"}
        className="orb-stage"
        data-testid="talk"
      >
        <Orb state={phase} levelRef={level} />
        <span className="orb-label">{talkLabel}</span>
      </button>
      <p id="voice-status" role="status" data-testid="voice-status" className="text-xl font-medium" style={{ color: "var(--ink-soft)" }}>{status}</p>
      {busy && (
        <button type="button" className="btn-secondary" onClick={cancel}>
          Cancel
        </button>
      )}

      <div aria-live="polite" className={`w-full text-left ${exchange || speechNote ? "card" : ""}`} data-testid="exchange">
        {exchange && (
          <>
            <p className="text-stone-600">You said</p>
            <p lang={exchange.language} className="mb-3 text-xl">{exchange.transcript}</p>
            <p className="text-stone-600">Saathi</p>
            <p lang={exchange.replyLanguage} className="text-xl font-semibold" data-testid="reply">{exchange.reply}</p>
            {exchange.fixedGuidance && <p className="text-sm text-stone-600" data-testid="fixed-guidance">Fixed safety guidance, not a generated reply.</p>}
          </>
        )}
        {speechNote && <p className="mt-2 text-amber-900" data-testid="speech-note">{speechNote}</p>}
        {exchange && canReplay && micAvailable && phase === "idle" && (
          <button type="button" className="btn-secondary mt-2" onClick={() => void replay()} data-testid="replay">
            Play again
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="w-full rounded-xl bg-red-50 p-3 text-left text-red-900" data-testid="voice-error">
          <p>{error}</p>
          <p className="mt-2">
            <a href="tel:112" className="font-semibold underline">
              Emergency? Call 112
            </a>
          </p>
          {pending && !busy && (
            <button type="button" className="btn-secondary mt-2" onClick={() => void send(pending)}>
              Try again
            </button>
          )}
        </div>
      )}

      <form
        className="card flex w-full flex-col gap-2 text-left"
        onSubmit={(e) => {
          e.preventDefault();
          const message = text.trim();
          if (!message || busy) return;
          setText("");
          unlockAudio();
          stopPlayback();
          void send({ key: crypto.randomUUID(), body: JSON.stringify({ text: message }), headers: { "content-type": "application/json" } });
        }}
      >
        <label className="font-semibold" htmlFor="typed-message">Or type a message</label>
        <div className="flex gap-2">
          <input id="typed-message" className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-stone-500 px-3" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={!textAvailable} />
          <button type="submit" className="btn-primary" disabled={!textAvailable || busy || !text.trim()}>
            Send
          </button>
        </div>
        {!textAvailable && <p className="text-sm text-stone-700">Typing needs a conversation key (ANTHROPIC_API_KEY or GEMINI_API_KEY), which is not set.</p>}
      </form>

      <p className="text-sm text-stone-700">
        Saathi notes a medicine only after you say yes to it.
      </p>
    </section>
  );
}
