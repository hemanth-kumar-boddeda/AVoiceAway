"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { encodeWav16kMono } from "@/lib/wav";
import { Orb } from "../ui/orb";
import { words, type Lang, type Words } from "./i18n";

type Phase = "idle" | "listening" | "thinking" | "speaking";
type Exchange = { transcript: string; reply: string; language: string; replyLanguage: string; fixedGuidance: boolean };
type Pending = { key: string; body: BodyInit; headers?: Record<string, string> };

const MAX_RECORD_MS = 28_000; // the server rejects recordings over 30 s
const START_TIMEOUT_MS = 10_000; // no sound this long after asking: treat the stream as failed and fetch the whole clip
// A silent clip played inside the tap. Browsers (iOS Safari especially) only let a page play sound that a tap "unlocked".
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

function errorMessage(err: unknown, w: Words): string {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "SecurityError") return w.micBlocked;
    if (err.name === "NotFoundError" || err.name === "OverconstrainedError") return w.noMic;
    if (err.name === "NotReadableError") return w.micBusy;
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

export function VoicePanel({ micAvailable, textAvailable, missing, lang = "en-IN", children }: { micAvailable: boolean; textAvailable: boolean; missing: string[]; lang?: Lang; children?: React.ReactNode }) {
  const w = words(lang);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [exchange, setExchange] = useState<Exchange | null>(null);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const typedField = useRef<HTMLInputElement | null>(null);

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
          setSpeechNote(w.speechEmergency);
        } else if (!signal.aborted) setSpeechNote(err instanceof DOMException && err.name === "NotAllowedError" ? w.speechBlocked : `${w.speechFailed} (${errorMessage(err, w)})`);
      } finally {
        stopPlayback();
      }
    },
    [playUrl, stopPlayback, w],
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
        if (!ctrl.signal.aborted) setError(errorMessage(err, w));
        else setPending(null);
      } finally {
        if (abort.current === ctrl) abort.current = null;
        setPhase("idle");
      }
    },
    [micAvailable, speak, w],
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
      setError(`Could not read the recording: ${errorMessage(err, w)}`);
      setPhase("idle");
    }
  }, [releaseMic, send, w]);

  async function startRecording() {
    unlockAudio();
    setError(null);
    setSpeechNote(null);
    setPending(null);
    stopPlayback();
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(w.noRecord);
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
      setError(errorMessage(err, w));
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
    if (phase === "thinking") return;
    if (phase === "idle") void startRecording();
    else if (phase === "listening") recorder.current?.stop();
    else if (phase === "speaking") cancel();
  }

  // Escape stops whatever is happening (listening, thinking or speaking) and returns to rest. cancel() only touches refs and setPhase.
  useEffect(() => {
    if (phase === "idle") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const talkLabel = { idle: w.talk, listening: w.tapToSend, thinking: w.thinking, speaking: w.stop }[phase];
  const status = {
    idle: micAvailable ? w.statusIdle : `${w.voiceNeeds} (${missing.join(" and ")})`,
    listening: w.statusListening,
    thinking: w.statusThinking,
    speaking: w.statusSpeaking,
  }[phase];
  const busy = phase !== "idle";
  const orbOff = !micAvailable || phase === "thinking";

  return (
    <>
      <div className="center">
        <h2 id="voice-heading" className="sr-only">{w.talk}</h2>
        {children}
        {/* The orb is the picture of what is really happening. Tapping it does what the Talk button does; screen readers use the button. */}
        <div className="orb-stage" data-disabled={orbOff} aria-hidden="true" onClick={() => !orbOff && onTalk()}>
          <Orb state={phase} levelRef={level} />
        </div>
        <p id="voice-status" role="status" data-testid="voice-status" className="text-center text-lg font-medium" style={{ color: "var(--ink-soft)" }}>{status}</p>
        {busy && (
          <button type="button" className="btn-secondary" onClick={cancel}>
            {w.cancel}
          </button>
        )}

        <div aria-live="polite" className={exchange || speechNote ? "exchange" : "sr-only"} data-testid="exchange">
          {exchange && (
            <>
              <p className="exchange-label">{w.youSaid}</p>
              <p lang={exchange.language} className="mb-3 text-xl">{exchange.transcript}</p>
              <p className="exchange-label">{w.saathi}</p>
              <p lang={exchange.replyLanguage} className="text-xl font-semibold" data-testid="reply">{exchange.reply}</p>
              {exchange.fixedGuidance && <p className="exchange-label mt-1" data-testid="fixed-guidance">{w.fixedGuidance}</p>}
            </>
          )}
          {speechNote && <p className="mt-2" style={{ color: "var(--warn-ink)" }} data-testid="speech-note">{speechNote}</p>}
        </div>
        {exchange && canReplay && micAvailable && phase === "idle" && (
          <button type="button" className="btn-secondary mt-2" onClick={() => void replay()} data-testid="replay">
            {w.playAgain}
          </button>
        )}

        {error && (
          <div role="alert" className="alert-box" data-testid="voice-error">
            <p>{error}</p>
            <p className="mt-2">
              <a href="tel:112" className="font-semibold underline">
                {w.emergencyCall}
              </a>
            </p>
            {pending && !busy && (
              <button type="button" className="btn-secondary mt-2" onClick={() => void send(pending)}>
                {w.tryAgain}
              </button>
            )}
          </div>
        )}
        <p className="exchange-label rule-note text-center">{w.notesRule}</p>
      </div>

      <div className="talkwrap">
        <form
          id="typed-form"
          className="sheet flex flex-col gap-2"
          hidden={!typing}
          onSubmit={(e) => {
            e.preventDefault();
            const message = text.trim();
            if (!message || busy) return;
            setText("");
            typedField.current?.focus();
            unlockAudio();
            stopPlayback();
            void send({ key: crypto.randomUUID(), body: JSON.stringify({ text: message }), headers: { "content-type": "application/json" } });
          }}
        >
          <label className="font-semibold" htmlFor="typed-message">{w.typeLabel}</label>
          <div className="flex gap-2">
            <input ref={typedField} id="typed-message" name="message" autoComplete="off" enterKeyHint="send" className="field" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} disabled={!textAvailable} />
            <button type="submit" className="btn-primary" disabled={!textAvailable || busy || !text.trim()}>
              {w.send}
            </button>
          </div>
          {!textAvailable && <p className="exchange-label">Typing needs a conversation key (ANTHROPIC_API_KEY or GEMINI_API_KEY), which is not set.</p>}
        </form>
        <button type="button" onClick={onTalk} disabled={!micAvailable} aria-disabled={phase === "thinking"} className="talk" data-testid="talk">
          <svg aria-hidden width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <rect x="9" y="3" width="6" height="12" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
          </svg>
          {talkLabel}
        </button>
        <button
          type="button"
          className="link-btn"
          aria-expanded={typing}
          aria-controls="typed-form"
          data-testid="type-toggle"
          onClick={() => {
            const open = !typing;
            setTyping(open);
            if (open) setTimeout(() => typedField.current?.focus(), 0);
          }}
        >
          {w.typeInstead}
        </button>
      </div>
    </>
  );
}
