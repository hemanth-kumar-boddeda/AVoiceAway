"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BAR_COUNT, type AudioLevels } from "@/lib/mic-session";
import { Orb, type OrbState } from "../ui/orb";
import { Spark } from "../ui/spark";
import { Icon } from "../ui/glyph";
import { useScene } from "./scene-art";
import { Persona } from "./persona";
import { useVoice } from "./voice-session";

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


/** The Talk screen's face of the hands-free session. The session itself lives in the elder layout (voice-session.tsx), so it keeps
 * listening and speaking while the elder moves between screens; this only draws it and reports that it is on screen. */
export function VoicePanel({ glance, children }: { /** The small care summary under the orb, shown only at rest. */ glance?: React.ReactNode; children?: React.ReactNode }) {
  const v = useVoice();
  const { w, slow, micAvailable, textAvailable, phase, active, heard, error, notice, exchange, speechNote, pending, canReplay, online, typing, setTyping, levels, level, send, unlockAudio, stopPlayback, onTalk, replay } = v;
  const { show } = useScene();
  const { sceneSink, setPanelMounted } = v;
  useEffect(() => {
    sceneSink.current = show;
    setPanelMounted(true);
    return () => {
      sceneSink.current = null;
      setPanelMounted(false);
    };
  }, [show, sceneSink, setPanelMounted]);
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
  const [look, setLook] = useState("orb"); // ?look=spark shows the alternative spark instead of the pearl orb
  useEffect(() => { setLook(new URLSearchParams(location.search).get("look") === "spark" ? "spark" : "orb"); }, []);
  const [text, setText] = useState("");
  const [reduced, setReduced] = useState(false);
  const typedField = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const status = {
    idle: micAvailable ? <><span className="st-long">{w.statusIdle}</span><span className="st-short">{w.statusIdleShort}</span></> : `${w.voiceNeeds} ${w.voiceOffHelp}`,
    listening: heard ? w.statusHeard : w.statusListening,
    thinking: slow ? w.statusSlow : w.statusThinking,
    speaking: w.statusSpeaking,
  }[phase];
  const busy = phase !== "idle";
  const orbState: OrbState = error && !busy ? "error" : phase;
  const talkLabel = active || busy ? w.stop : w.talk;
  // The CSS shows the headline, Amma and the language toggle at rest and the conversation layout while anything is happening.
  const convo = busy || active || Boolean(exchange) || Boolean(error);
  useEffect(() => {
    const app = centerBox.current?.closest<HTMLElement>(".app");
    if (app) app.dataset.convo = convo ? "1" : "0";
  }, [convo]);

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
          <span className="talk-label">{active || busy ? talkLabel : w.tapToTalk}</span>
          {!active && !busy && <span className="talk-sub">{w.talkSub}</span>}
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