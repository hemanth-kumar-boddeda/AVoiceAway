"use client";

import { isScene } from "@/lib/scene";
import { isVisual } from "@/lib/visuals";
import { useScene } from "./scene-art";
import { Persona } from "./persona";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BAR_COUNT, emptyLevels, MicSession, type AudioLevels } from "@/lib/mic-session";
import { Orb, type OrbState } from "../ui/orb";
import { Spark } from "../ui/spark";
import { words, type Lang, type Words } from "./i18n";

type Phase = "idle" | "listening" | "thinking" | "speaking";
type Exchange = { transcript: string; reply: string; language: string; replyLanguage: string; fixedGuidance: boolean };
type Pending = { key: string; body: BodyInit; headers?: Record<string, string> };

const START_TIMEOUT_MS = 10_000; // no sound this long after asking: treat the stream as failed and fetch the whole clip
const RESUME_DELAY_MS = 600; // after a reply ends, wait for the room to settle before listening again, so the tail of the reply is never heard as speech
const MAX_TURNS_PER_SESSION = 30; // a long chat pauses itself; nothing keeps listening or spending without limit
const MAX_QUIET_IN_A_ROW = 3; // three "nothing clear heard" answers in a row end the session instead of looping
const MAX_ERRORS_IN_A_ROW = 3;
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

/** Bars drawn from the real frequency spectrum of whatever is being heard or played. They settle to nothing in silence. */
function WaveBars({ levels, live, reduced }: { levels: React.MutableRefObject<AudioLevels>; live: boolean; reduced: boolean }) {
  const row = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const bars = Array.from(el.children) as HTMLElement[];
    const set = (v: (i: number) => number) => bars.forEach((b, i) => (b.style.transform = `scaleY(${Math.max(0.08, Math.min(1, v(i))).toFixed(3)})`));
    if (!live || reduced) {
      set(() => 0.08);
      return;
    }
    let raf = 0;
    const loop = () => {
      set((i) => levels.current.bars[i] * 1.4);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [live, reduced, levels]);
  return (
    <div ref={row} className="wavebars" aria-hidden="true" data-testid="wavebars" data-live={live}>
      {Array.from({ length: BAR_COUNT }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}

export function VoicePanel({ micAvailable, textAvailable, missing, lang = "en-IN", onboarding = false, children }: { micAvailable: boolean; textAvailable: boolean; missing: string[]; lang?: Lang; onboarding?: boolean; children?: React.ReactNode }) {
  const w = words(lang);
  const router = useRouter();
  const { show } = useScene();
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [active, setActive] = useState(false);
  const [heard, setHeard] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exchange, setExchange] = useState<Exchange | null>(null);
  const exchangeBox = useRef<HTMLDivElement | null>(null);
  // The newest words are brought into view: on a small phone the panel scrolls, and the reply must not hide behind the controls.
  useEffect(() => {
    if (exchange) exchangeBox.current?.scrollIntoView?.({ block: "nearest" });
  }, [exchange, phase]);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [look, setLook] = useState("orb"); // ?look=spark shows the alternative spark instead of the pearl orb
  useEffect(() => { setLook(new URLSearchParams(location.search).get("look") === "spark" ? "spark" : "orb"); }, []);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [reduced, setReduced] = useState(false);
  const typedField = useRef<HTMLInputElement | null>(null);

  const session = useRef<MicSession | null>(null);
  const activeRef = useRef(false);
  const phaseRef = useRef<Phase>("idle");
  const abort = useRef<AbortController | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const lastTurn = useRef<string | null>(null);
  const [canReplay, setCanReplay] = useState(false);
  const streak = useRef({ quiet: 0, errors: 0, turns: 0 });
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const meterRaf = useRef(0);

  // Real audio levels for the orb and the bars: the microphone while listening, the reply audio while speaking.
  const levels = useRef<AudioLevels>(emptyLevels());
  const level = useRef(0);

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // One audio element per session, unlocked by the tap, so replies are allowed to play on every browser.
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

  const closeSession = useCallback(() => {
    activeRef.current = false;
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    cancelAnimationFrame(meterRaf.current);
    session.current?.close();
    session.current = null;
    // An element that was routed through a closed audio graph can never play again, so the next session gets a new one.
    player.current = null;
    levels.current = emptyLevels();
    level.current = 0;
  }, []);

  const endSession = useCallback(
    (message?: string) => {
      abort.current?.abort();
      stopPlayback();
      closeSession();
      setActive(false);
      setHeard(false);
      setPhase("idle");
      if (message !== undefined) setNotice(message);
    },
    [closeSession, setPhase, stopPlayback],
  );

  useEffect(
    () => () => {
      abort.current?.abort();
      stopPlayback();
      closeSession();
    },
    [closeSession, stopPlayback],
  );

  // Plays an audio source to the end (or until cancelled). `url` may be a streaming endpoint: playback begins as soon
  // as the first bytes arrive, about a quarter of a second after the request, instead of after the whole clip.
  const playUrl = useCallback(
    async (url: string, signal: AbortSignal) => {
      const audio = audioElement();
      session.current?.attachPlayback(audio);
      audio.pause();
      await new Promise<void>((resolve, reject) => {
        const giveUp = setTimeout(() => reject(new Error("The reply took too long to start.")), START_TIMEOUT_MS);
        const done = () => clearTimeout(giveUp);
        audio.onplaying = () => {
          done();
          levels.current = emptyLevels(); // nothing left over from the microphone: from here the bars show only the reply audio
          setPhase("speaking");
          session.current?.setMode("barge"); // only a clear, sustained voice over the reply counts as an interruption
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
    },
    [audioElement, setPhase],
  );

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

  // Back to listening after a turn: the reply is over, so wait a moment for its tail to die away, then open the ears again.
  const resume = useCallback(() => {
    const s = session.current;
    if (!s || !activeRef.current) {
      setPhase("idle");
      return;
    }
    setPhase("listening");
    if (resumeTimer.current) clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => {
      if (activeRef.current && session.current === s && phaseRef.current === "listening") s.setMode("listen");
    }, RESUME_DELAY_MS);
  }, [setPhase]);

  const send = useCallback(
    async (job: Pending) => {
      setPending(job);
      setError(null);
      setNotice(null);
      setPhase("thinking");
      session.current?.setMode("hold");
      const ctrl = new AbortController();
      abort.current = ctrl;
      try {
        const res = await fetch("/api/voice/turn", { method: "POST", body: job.body, headers: { "idempotency-key": job.key, ...job.headers }, signal: ctrl.signal });
        if (!res.ok) throw new Error(await apiMessage(res));
        const data = await res.json();
        setPending(null);
        if (data.status === "no_speech") {
          // Nothing clear was heard: say so in text only (no spoken reply is paid for), and give up after a few in a row.
          setNotice(data.message);
          streak.current.quiet += 1;
          if (activeRef.current && streak.current.quiet >= MAX_QUIET_IN_A_ROW) endSession(w.endedQuiet);
          return;
        }
        streak.current.quiet = 0;
        streak.current.errors = 0;
        streak.current.turns += 1;
        if (isScene(data.scene)) show(data.scene, Array.isArray(data.visuals) ? data.visuals.filter(isVisual).slice(0, 2) : null); // the picture follows what really happened in this turn
        setExchange({ transcript: data.transcript, reply: data.reply, language: data.language, replyLanguage: data.replyLanguage ?? data.language, fixedGuidance: data.guidance === "fixed" });
        // A spoken change to language, voice or speed: the screen is re-read so it is written in the new language too.
        if (data.care?.kind === "changed" && data.care.detail?.what === "settings") router.refresh();
        // Spoken setup: the screen is re-read after each answer, so the language, the name and the finished home screen follow what was said.
        const setupTurn = data.care?.detail?.what === "onboarding";
        const emergency = data.guidance === "fixed" ? { text: data.reply, lang: data.replyLanguage ?? data.language } : undefined;
        if (data.control === "repeat" && lastTurn.current) {
          if (micAvailable) await speak(lastTurn.current, ctrl.signal);
        } else if (micAvailable) await speak(data.turnId, ctrl.signal, emergency);
        if (ctrl.signal.aborted) return;
        if (setupTurn) router.refresh();
        if (data.control === "end") endSession();
        else if (activeRef.current && streak.current.turns >= MAX_TURNS_PER_SESSION) endSession(w.endedCap);
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setError(errorMessage(err, w));
          streak.current.errors += 1;
          if (activeRef.current && streak.current.errors >= MAX_ERRORS_IN_A_ROW) endSession();
        } else setPending(null);
      } finally {
        if (abort.current === ctrl) abort.current = null;
        if (activeRef.current) resume();
        else setPhase("idle");
      }
    },
    [endSession, micAvailable, resume, router, setPhase, show, speak, w],
  );

  const sendRef = useRef(send);
  sendRef.current = send;

  // Spoken setup: the current question is fetched as a stored reply and spoken, then the ears open for the answer.
  async function askSetupQuestion() {
    setPhase("thinking");
    session.current?.setMode("hold");
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const res = await fetch("/api/voice/onboarding", { method: "POST", signal: ctrl.signal });
      if (!res.ok) throw new Error(await apiMessage(res));
      const data = await res.json();
      if (data.active) {
        setExchange({ transcript: "", reply: data.text, language: data.language, replyLanguage: data.language, fixedGuidance: false });
        if (micAvailable) await speak(data.turnId, ctrl.signal);
      }
    } catch (err) {
      if (!ctrl.signal.aborted) setError(errorMessage(err, w));
    } finally {
      if (abort.current === ctrl) abort.current = null;
      if (activeRef.current) resume();
      else setPhase("idle");
    }
  }

  async function startSession() {
    unlockAudio();
    setError(null);
    setNotice(null);
    setSpeechNote(null);
    setPending(null);
    stopPlayback();
    streak.current = { quiet: 0, errors: 0, turns: 0 };
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === "undefined") {
      setError(w.noRecord);
      return;
    }
    try {
      const s = await MicSession.open({
        onSpeechStart: () => setHeard(true),
        onDiscard: () => setHeard(false),
        onUtterance: (wav) => {
          setHeard(false);
          const form = new FormData();
          form.append("audio", new Blob([wav as BlobPart], { type: "audio/wav" }), "speech.wav");
          void sendRef.current({ key: crypto.randomUUID(), body: form });
        },
        onBargeIn: () => {
          // The person started talking over the reply: stop the reply at once and treat the interruption as their turn.
          abort.current?.abort();
          stopPlayback();
          setHeard(true);
          setPhase("listening");
        },
        onIdle: () => endSession(w.endedIdle),
      });
      session.current = s;
      activeRef.current = true;
      setActive(true);
      s.attachPlayback(audioElement());
      const loop = () => {
        const cur = session.current;
        if (!cur) return;
        const p = phaseRef.current;
        if (p === "listening") cur.mic.read(levels.current, cur.ctx.sampleRate);
        else if (p === "speaking" && cur.playback) {
          cur.playback.read(levels.current, cur.ctx.sampleRate);
          cur.setPlaybackLevel(levels.current.rms);
        } else {
          // Not hearing or playing anything right now: the picture settles instead of pretending.
          const l = levels.current;
          l.rms *= 0.8;
          l.low *= 0.8;
          l.mid *= 0.8;
          l.high *= 0.8;
          for (let i = 0; i < l.bars.length; i++) l.bars[i] *= 0.8;
        }
        level.current = levels.current.rms;
        meterRaf.current = requestAnimationFrame(loop);
      };
      meterRaf.current = requestAnimationFrame(loop);
      if (onboarding) void askSetupQuestion();
      else {
        setPhase("listening");
        s.setMode("listen");
      }
    } catch (err) {
      closeSession();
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

  function stopEverything() {
    if (activeRef.current) endSession();
    else {
      abort.current?.abort();
      stopPlayback();
      setPhase("idle");
    }
  }

  // Escape stops whatever is happening (listening, thinking or speaking) and returns to rest.
  useEffect(() => {
    if (phase === "idle" && !active) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && stopEverything();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, active]);

  function onTalk() {
    if (active || phase !== "idle") stopEverything();
    else void startSession();
  }

  const status = {
    idle: micAvailable ? <><span className="st-long">{w.statusIdle}</span><span className="st-short">{w.statusIdleShort}</span></> : `${w.voiceNeeds} (${missing.join(" and ")})`,
    listening: heard ? w.statusHeard : w.statusListening,
    thinking: w.statusThinking,
    speaking: w.statusSpeaking,
  }[phase];
  const busy = phase !== "idle";
  const orbState: OrbState = error && !busy ? "error" : phase;
  const talkLabel = active || busy ? w.stop : w.talk;

  return (
    <>
      <div className="center">
        <h2 id="voice-heading" className="sr-only">{w.talk}</h2>
        <Persona />
        {children}
        {/* The orb is the picture of what is really happening: it moves with the measured sound of the microphone and of the reply. */}
        <div className="orb-row">
          <div className="orb-stage" data-disabled={!micAvailable} aria-hidden="true" onClick={() => micAvailable && onTalk()}>
            {look === "spark" ? <Spark state={orbState} levelRef={level} levelsRef={levels} /> : <Orb state={orbState} levelRef={level} levelsRef={levels} />}
          </div>
        </div>
        <WaveBars levels={levels} live={active && (phase === "listening" || phase === "speaking")} reduced={reduced} />
        <p id="voice-status" role="status" data-testid="voice-status" className="text-center text-lg font-medium" style={{ color: "var(--ink-soft)" }}>{status}</p>
        {notice && <p className="text-center text-base" style={{ color: "var(--ink-soft)" }} data-testid="session-note">{notice}</p>}

        <div ref={exchangeBox} aria-live="polite" className={exchange || speechNote ? "exchange" : "sr-only"} data-testid="exchange">
          {exchange && (
            <>
              {exchange.transcript && (
                <div className="ex-said">
                  <p className="exchange-label">{w.youSaid}</p>
                  <p lang={exchange.language} className="mb-3 text-xl">{exchange.transcript}</p>
                </div>
              )}
              <p className="exchange-label">{w.avoiceaway}</p>
              <p lang={exchange.replyLanguage} className="text-xl font-semibold" data-len={exchange.reply.length > 150 ? "l" : exchange.reply.length > 80 ? "m" : "s"} data-testid="reply">{exchange.reply}</p>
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
            {pending && phase !== "thinking" && phase !== "speaking" && (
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
        <button type="button" onClick={onTalk} disabled={!micAvailable} className="talk" data-testid="talk" data-session={active ? "on" : "off"}>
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
