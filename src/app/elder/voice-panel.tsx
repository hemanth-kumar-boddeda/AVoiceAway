"use client";

import { isScene } from "@/lib/scene";
import { isVisual } from "@/lib/visuals";
import { useScene } from "./scene-art";
import { Persona } from "./persona";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { heldEmergencyAudio, prefetchEmergencyAudio } from "@/lib/emergency-audio";
import { BAR_COUNT, emptyLevels, MicSession, type AudioLevels } from "@/lib/mic-session";
import { DEFAULT_TUNING, type VoiceTuning } from "@/lib/vad";
import { recordTiming } from "@/lib/voice-timing";
import { Orb, type OrbState } from "../ui/orb";
import { Spark } from "../ui/spark";
import { words, type Lang, type Words } from "./i18n";
import { Icon } from "../ui/glyph";

type Phase = "idle" | "listening" | "thinking" | "speaking";
type Exchange = { transcript: string; reply: string; language: string; replyLanguage: string; fixedGuidance: boolean };
type Pending = { key: string; body: BodyInit; headers?: Record<string, string>; speechEndAt?: number };

const START_TIMEOUT_MS = 10_000; // no sound this long after asking: treat the stream as failed and fetch the whole clip
const RESUME_DELAY_MS = 600; // after a reply ends, wait for the room to settle before listening again, so the tail of the reply is never heard as speech
const MAX_TURNS_PER_SESSION = 30; // a long chat pauses itself; nothing keeps listening or spending without limit
const MAX_QUIET_IN_A_ROW = 3; // three "nothing clear heard" answers in a row end the session instead of looping
const MAX_ERRORS_IN_A_ROW = 3;
// A silent clip played inside the tap. Browsers (iOS Safari especially) only let a page play sound that a tap "unlocked".
const SILENCE = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

/** A failed request, carrying only the server's machine-readable code: the elder is shown plain words in their own language, never the
 * server's English text or a provider or setting name (finale U2). */
class ApiError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code);
    this.name = "ApiError";
  }
}

function errorMessage(err: unknown, w: Words, canType = true): string {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "SecurityError") return canType ? w.micBlocked : w.micBlockedNoType;
    if (err.name === "NotFoundError" || err.name === "OverconstrainedError") return canType ? w.noMic : w.noMicNoType;
    if (err.name === "NotReadableError") return w.micBusy;
  }
  if (err instanceof ApiError) {
    if (err.code === "provider_not_configured") return `${w.voiceNeeds} ${w.voiceOffHelp}`;
    if (err.code === "rate_limited") return w.tooMany;
    if (err.code === "speech_budget") return canType ? w.resting : w.restingNoType;
    if (err.code === "bad_audio" || err.code === "too_large") return w.badAudio;
    if (err.code === "turn_in_progress") return w.busyTurn;
    if (err.code === "unauthenticated") return w.pairAgain;
    return w.svcDown;
  }
  // fetch() rejects with a TypeError when there is no connection at all.
  if (err instanceof TypeError) return w.offline;
  return w.svcDown;
}

async function apiError(res: Response): Promise<ApiError> {
  const json = await res.json().catch(() => null);
  return new ApiError(typeof json?.error?.code === "string" ? json.error.code : "http_" + res.status, res.status);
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
      el.dataset.source = levels.current.source ?? "none"; // same frame as the bars, so a reader can tell mic from playback exactly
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

export function VoicePanel({ micAvailable, textAvailable, lang = "en-IN", onboarding = false, tuning = DEFAULT_TUNING, glance, children }: { micAvailable: boolean; textAvailable: boolean; lang?: Lang; onboarding?: boolean; tuning?: VoiceTuning; /** The small care summary under the orb, shown only at rest. */ glance?: React.ReactNode; children?: React.ReactNode }) {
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
  const centerBox = useRef<HTMLDivElement | null>(null);
  const errorBox = useRef<HTMLDivElement | null>(null);
  // Bring a reply or a problem message fully into the centre panel's view, top first (never only its last line), without
  // scrolling the whole page. The panel is the only scrolling area, so nothing can hide behind the Talk button.
  const reveal = useCallback((el: HTMLElement | null) => {
    const c = centerBox.current;
    if (!el || !c) return;
    const er = el.getBoundingClientRect();
    const cr = c.getBoundingClientRect();
    // Whole element when it fits (bottom edge included); otherwise its start, which is where the words begin.
    if (er.height <= cr.height - 8 && er.top >= cr.top && er.bottom > cr.bottom) c.scrollTop += er.bottom - cr.bottom + 4;
    else if (er.top < cr.top || er.bottom > cr.bottom) c.scrollTop += er.top - cr.top - 4;
  }, []);
  // The newest words are brought into view: on a small phone the panel scrolls, and the reply must not hide behind the controls.
  useEffect(() => {
    // After layout settles (the orb shrinks when a reply appears), so the measured positions are final.
    if (exchange) requestAnimationFrame(() => reveal(exchangeBox.current));
  }, [exchange, phase, reveal]);
  useEffect(() => {
    if (error) requestAnimationFrame(() => reveal(errorBox.current));
  }, [error, reveal]);
  // Large system text or a short phone: when the centre panel cannot hold its content, the greeting line steps aside first
  // (data-tight on the app). It comes back only when everything would fit with it shown again, so it never flickers.
  useEffect(() => {
    const c = centerBox.current;
    const app = c?.closest<HTMLElement>(".app");
    if (!c || !app || app.dataset.stage === "1") return;
    const greet = app.querySelector<HTMLElement>(".greet");
    let greetH = 0;
    const check = () => {
      const tight = app.hasAttribute("data-tight");
      if (!tight && greet) greetH = greet.offsetHeight;
      const overflow = c.scrollHeight - c.clientHeight;
      if (!tight && overflow > 2 && greetH > 0) app.setAttribute("data-tight", "");
      else if (tight && overflow + greetH < -8) app.removeAttribute("data-tight");
    };
    const ro = new ResizeObserver(() => requestAnimationFrame(check));
    ro.observe(c);
    for (const el of Array.from(c.children)) ro.observe(el);
    check();
    return () => ro.disconnect();
  }, [exchange, error, phase]);
  const [speechNote, setSpeechNote] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [look, setLook] = useState("orb"); // ?look=spark shows the alternative spark instead of the pearl orb
  useEffect(() => { setLook(new URLSearchParams(location.search).get("look") === "spark" ? "spark" : "orb"); }, []);
  // Keep a copy of any APPROVED stored emergency recording while online (nothing is generated; with none approved, nothing is kept).
  useEffect(() => void prefetchEmergencyAudio(["te-IN", "hi-IN", "en-IN"]), []);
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
  const seq = useRef(0); // a reply whose number is no longer current is stale and never played
  const awaiting = useRef(false); // true while the conversation reply is still being made
  const unheard = useRef(false); // the last reply was talked over before it finished
  const quiet = useRef({ prompted: false, skip: 0 });
  const [canReplay, setCanReplay] = useState(false);
  // Real connection state from the browser; the banner appears and clears as it changes. Nothing is retried on the elder's behalf.
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", sync); };
  }, []);
  const streak = useRef({ quiet: 0, errors: 0, turns: 0 });
  const resumeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const meterRaf = useRef(0);
  // The spoken turn being timed, from the moment the person stopped speaking until the reply is first heard.
  const timing = useRef<{ from: number; row: Record<string, number> } | null>(null);
  const config = { fast: Number(tuning.fast), endSilenceMs: tuning.endSilenceMs, bargeHoldMs: tuning.bargeHoldMs };
  const configRef = useRef(config);
  configRef.current = config;
  const mark = useCallback((name: string) => {
    const t = timing.current;
    if (t) t.row[name] ??= performance.now() - t.from;
  }, []);
  const flushTiming = useCallback(() => {
    const t = timing.current;
    timing.current = null;
    if (t) recordTiming({ kind: "turn", ...configRef.current, ...t.row });
  }, []);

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
      seq.current += 1;
      awaiting.current = false;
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
          mark("playingMs");
          levels.current = emptyLevels(); // nothing left over from the microphone: from here the bars show only the reply audio
          setPhase("speaking");
          // Starting again resets the interruption detector, which then measures this reply's echo.
          session.current?.setMode("hold");
          session.current?.setMode("barge");
        };
        audio.onended = () => {
          done();
          unheard.current = false; // heard to the end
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
    [audioElement, mark, setPhase],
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
          if (!res.ok) throw await apiError(res);
          const blobUrl = URL.createObjectURL(await res.blob());
          try {
            await playUrl(blobUrl, signal);
          } finally {
            URL.revokeObjectURL(blobUrl);
          }
        }
      } catch (err) {
        // Emergency guidance must never be silent. First choice: the approved stored recording this page already holds (it plays
        // even if the connection has dropped); then this device's own speech engine reading the same fixed words.
        const held = !signal.aborted && emergency ? heldEmergencyAudio(emergency.lang) : null;
        if (held) {
          const url = URL.createObjectURL(held);
          try {
            setSpeechNote(w.speechEmergencyRecorded);
            await playUrl(url, signal);
            return;
          } catch {
            /* fall through to the phone's own voice */
          } finally {
            URL.revokeObjectURL(url);
          }
        }
        if (!signal.aborted && emergency && typeof window !== "undefined" && "speechSynthesis" in window) {
          // Spaced digits, so the device says "one one two" and not "one hundred and twelve".
          const u = new SpeechSynthesisUtterance(emergency.text.replace(/(?<![\d.])112(?!\d)/g, "1 1 2"));
          u.lang = emergency.lang;
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(u);
          setSpeechNote(w.speechEmergency);
        } else if (!signal.aborted) setSpeechNote(err instanceof DOMException && err.name === "NotAllowedError" ? w.speechBlocked : w.speechFailed);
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
      session.current?.setMode("barge"); // speaking while the reply is being made takes the turn back
      let mine = ++seq.current;
      awaiting.current = true;
      const ctrl = new AbortController();
      abort.current = ctrl;
      // A retry has no honest "end of speech", so only the first attempt is timed.
      const own = job.speechEndAt === undefined ? null : { from: job.speechEndAt, row: { endpointMs: performance.now() - job.speechEndAt } as Record<string, number> };
      delete job.speechEndAt;
      timing.current = own;
      try {
        const res = await fetch("/api/voice/turn", { method: "POST", body: job.body, headers: { "idempotency-key": job.key, ...(unheard.current ? { "x-reply-unheard": "1" } : {}), ...job.headers }, signal: ctrl.signal });
        if (!res.ok) throw await apiError(res);
        const data = await res.json();
        if (mine !== seq.current) {
          // Talked over while it was being made: dropped, except emergency guidance, which is always shown and spoken.
          if (data.guidance !== "fixed" || ctrl.signal.aborted) return;
          mine = ++seq.current;
          session.current?.setMode("hold");
        }
        awaiting.current = false;
        mark("responseMs");
        if (own) {
          const l = data.latencyMs ?? {};
          // netMs: what the request spent outside the server handler (upload, queueing, download), from the browser's own clock.
          Object.assign(own.row, { sttMs: l.stt, llmMs: l.llm, llmCalls: l.llmCalls, llmMaxMs: l.llmMaxMs, llm1Ms: l.llm1Ms, llm2Ms: l.llm2Ms, llm3Ms: l.llm3Ms, llm4Ms: l.llm4Ms, prepMs: l.prepMs, checkMs: l.checkMs, dbMs: l.dbMs, serverMs: l.totalMs, handlerMs: l.handlerMs, netMs: typeof l.handlerMs === "number" ? own.row.responseMs - own.row.endpointMs - l.handlerMs : undefined });
        }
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
        if (data.control === "pause") {
          quiet.current.skip = 1; // they asked for a moment: no prompt for it
          return;
        }
        if (isScene(data.scene)) show(data.scene, Array.isArray(data.visuals) ? data.visuals.filter(isVisual).slice(0, 2) : null); // the picture follows what really happened in this turn
        setExchange({ transcript: data.transcript, reply: data.reply, language: data.language, replyLanguage: data.replyLanguage ?? data.language, fixedGuidance: data.guidance === "fixed" });
        // Fixed emergency guidance gets the whole centre panel: the typing sheet closes so nothing competes with it.
        if (data.guidance === "fixed") setTyping(false);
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
        if (mine !== seq.current) return;
        if (!ctrl.signal.aborted) {
          if (own) Object.assign(own.row, { failed: 1, timeout: err instanceof ApiError && err.code === "model_timeout" ? 1 : 0 }); // counted in the timing report
          setError(errorMessage(err, w, textAvailable));
          streak.current.errors += 1;
          // At the usage limit listening stops at once, so nothing more is sent to speech-to-text. Tapping Talk again still
          // lets the server's small emergency allowance hear a call for help.
          const limited = err instanceof ApiError && err.code === "rate_limited";
          if (limited) setPending(null);
          if (activeRef.current && (limited || streak.current.errors >= MAX_ERRORS_IN_A_ROW)) endSession();
        } else setPending(null);
      } finally {
        if (abort.current === ctrl) abort.current = null;
        if (own && timing.current === own) flushTiming();
        if (mine === seq.current) {
          awaiting.current = false;
          if (activeRef.current) resume();
          else setPhase("idle");
        }
      }
    },
    [endSession, flushTiming, mark, micAvailable, resume, router, setPhase, show, speak, textAvailable, w],
  );

  const sendRef = useRef(send);
  sendRef.current = send;

  // Spoken setup: the current question is fetched as a stored reply and spoken, then the ears open for the answer.
  async function askSetupQuestion(path = "/api/voice/onboarding") {
    setPhase("thinking");
    session.current?.setMode("hold");
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const res = await fetch(path, { method: "POST", signal: ctrl.signal });
      if (!res.ok) throw await apiError(res);
      const data = await res.json();
      if (data.active) {
        setExchange({ transcript: "", reply: data.text, language: data.language, replyLanguage: data.language, fixedGuidance: false });
        if (micAvailable) await speak(data.turnId, ctrl.signal);
        router.refresh(); // the greeting finished setup: typing and the home line follow
      }
    } catch (err) {
      if (!ctrl.signal.aborted) setError(errorMessage(err, w, textAvailable));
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
    quiet.current = { prompted: false, skip: 0 };
    unheard.current = false;
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === "undefined") {
      setError(textAvailable ? w.noRecord : w.noRecordNoType);
      if (textAvailable) setTyping(true);
      return;
    }
    try {
      const s = await MicSession.open({
        onSpeechStart: () => setHeard(true),
        onDiscard: () => setHeard(false),
        onUtterance: (wav, speechEndAt) => {
          setHeard(false);
          const form = new FormData();
          form.append("audio", new Blob([wav as BlobPart], { type: "audio/wav" }), "speech.wav");
          void sendRef.current({ key: crypto.randomUUID(), body: form, speechEndAt });
        },
        onBargeIn: (onsetAt) => {
          // The person started talking over the reply: stop it at once and treat the interruption as their turn.
          unheard.current = true;
          if (awaiting.current) {
            // Still being made: the request is left to finish (it may be an emergency), but its reply will not be played.
            seq.current += 1;
            awaiting.current = false;
          } else abort.current?.abort();
          stopPlayback();
          recordTiming({ kind: "barge", ...configRef.current, cancelMs: performance.now() - onsetAt, outputLatencyMs: (session.current?.ctx.outputLatency ?? NaN) * 1000 });
          flushTiming();
          setHeard(true);
          setPhase("listening");
        },
        // One gentle spoken prompt per session; if it stays quiet, listening stops without another word.
        onIdle: () => {
          const s = session.current;
          if (quiet.current.skip > 0) {
            quiet.current.skip -= 1;
            s?.setMode("hold");
            s?.setMode("listen");
          } else if (quiet.current.prompted) endSession(w.endedIdle);
          else {
            quiet.current.prompted = true;
            void askSetupQuestion("/api/voice/onboarding?quiet=1");
          }
        },
      }, tuning);
      session.current = s;
      activeRef.current = true;
      setActive(true);
      s.attachPlayback(audioElement());
      const loop = () => {
        const cur = session.current;
        if (!cur) return;
        const p = phaseRef.current;
        if (p === "listening") {
          cur.mic.read(levels.current, cur.ctx.sampleRate);
          levels.current.source = "mic";
        } else if (p === "speaking" && cur.playback) {
          cur.playback.read(levels.current, cur.ctx.sampleRate);
          levels.current.source = "playback";
          cur.setPlaybackLevel(levels.current.rms);
          // First sample with real sound in it: a clip can begin with silence, so "playing" alone is not "heard".
          if (levels.current.rms > 0.02 && timing.current && timing.current.row.audibleMs === undefined) {
            mark("audibleMs");
            timing.current.row.outputLatencyMs = (cur.ctx.outputLatency ?? NaN) * 1000;
          }
        } else {
          levels.current.source = "none";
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
      setError(errorMessage(err, w, textAvailable));
      // The message says "type below": open the typing sheet so that is true (no focus, so no keyboard jumps up uninvited).
      if (textAvailable && err instanceof DOMException && err.name !== "NotReadableError") setTyping(true);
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
    idle: micAvailable ? <><span className="st-long">{w.statusIdle}</span><span className="st-short">{w.statusIdleShort}</span></> : `${w.voiceNeeds} ${w.voiceOffHelp}`,
    listening: heard ? w.statusHeard : w.statusListening,
    thinking: w.statusThinking,
    speaking: w.statusSpeaking,
  }[phase];
  const busy = phase !== "idle";
  const orbState: OrbState = error && !busy ? "error" : phase;
  const talkLabel = active || busy ? w.stop : w.talk;

  return (
    <>
      <div className="center" ref={centerBox} tabIndex={0} role="region" aria-labelledby="voice-heading" data-phase={orbState} data-session={active ? "on" : "off"}>
        <h2 id="voice-heading" className="sr-only">{w.talk}</h2>
        <Persona />
        {children}
        {/* The orb is the picture of what is really happening: it moves with the measured sound of the microphone and of the reply.
            The halo rings around it are drawn per phase (breathing at rest, rising rings while listening, a turning arc while thinking). */}
        <div className="orb-row">
          <div className="voice-orb" data-phase={orbState}>
            <span className="voice-halo" aria-hidden="true"><i /><i /><i /></span>
            <div className="orb-stage" data-disabled={!micAvailable} aria-hidden="true" onClick={() => micAvailable && onTalk()}>
              {look === "spark" ? <Spark state={orbState} levelRef={level} levelsRef={levels} /> : <Orb state={orbState} levelRef={level} levelsRef={levels} />}
            </div>
          </div>
        </div>
        <div className="voice-state" data-phase={orbState}>
          <WaveBars levels={levels} live={active && (phase === "listening" || phase === "speaking")} reduced={reduced} />
          <p id="voice-status" role="status" data-testid="voice-status" className="voice-status">{status}</p>
        </div>
        {!online && (
          <p role="status" className="net-banner" data-testid="net-offline"><Icon name="wifiOff" size={22} />{w.offline}</p>
        )}
        {notice && <p className="voice-notice" data-testid="session-note">{notice}</p>}

        <div ref={exchangeBox} aria-live="polite" className={exchange || speechNote ? "exchange" : "sr-only"} data-testid="exchange" data-fixed={exchange?.fixedGuidance ? "true" : undefined}>
          {exchange && (
            <>
              {exchange.transcript && (
                <div className="ex-said">
                  <p className="exchange-label">{w.youSaid}</p>
                  <p lang={exchange.language} className="ex-said-text">{exchange.transcript}</p>
                </div>
              )}
              <div className="ex-reply">
                <p className="exchange-label">{w.avoiceaway}</p>
                {/* Above the words, so it is on screen whenever the start of the guidance is (finale U1). */}
                {exchange.fixedGuidance && <p className="exchange-label ex-fixed" data-testid="fixed-guidance"><Icon name="shield" size={16} />{w.fixedGuidance}</p>}
                <p lang={exchange.replyLanguage} className="ex-reply-text" data-len={exchange.reply.length > 150 ? "l" : exchange.reply.length > 80 ? "m" : "s"} data-testid="reply">{exchange.reply}</p>
              </div>
            </>
          )}
          {speechNote && <p className="ex-note" data-testid="speech-note">{speechNote}</p>}
        </div>
        {exchange && canReplay && micAvailable && phase === "idle" && (
          <button type="button" className="btn-secondary btn-icon-text" onClick={() => void replay()} data-testid="replay">
            <Icon name="replay" size={20} />
            {w.playAgain}
          </button>
        )}

        {error && (
          <div ref={errorBox} role="alert" className="alert-box" data-testid="voice-error">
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

      <div className="talkwrap" data-phase={orbState}>
        {!active && phase === "idle" && !exchange && !error && glance}
        <form
          id="typed-form"
          className="sheet flex flex-col gap-2"
          hidden={!typing || !textAvailable}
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
        </form>
        <button type="button" onClick={onTalk} disabled={!micAvailable} className="talk" data-testid="talk" data-session={active ? "on" : "off"} data-busy={active || busy ? "true" : "false"}>
          <span className="talk-icon"><Icon name={active || busy ? "stop" : "mic"} size={30} /></span>
          <span className="talk-label">{talkLabel}</span>
        </button>
        {/* Typing is offered only when it can work: no dead "Type instead" link and no setting names on the elder's screen (finale U2). */}
        {textAvailable && <button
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
          <Icon name="keyboard" size={20} />
          {w.typeInstead}
        </button>}
      </div>
    </>
  );
}
