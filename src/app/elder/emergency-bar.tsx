"use client";

import { words, type Lang } from "./i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { useScene } from "./scene-art";
import { Icon } from "../ui/glyph";
import { ElderNav } from "./elder-nav";

type AlertStatus = { id: string; state: string; createdAt: string; text: string; /** The line's own language (the spoken one), so it is shaped with the right font and read in the right voice. */ language?: string } | null;

/**
 * Always on screen, never scrolled away: Call 112 (opens the phone dialer) and the two-tap "alert my family" button.
 * The alert line comes from the server and only changes when evidence arrives. Nothing here says help is coming.
 */
/** `dock`: the bar also carries the bottom navigation, and its SOS slot opens the same two-step confirmation. */
export function EmergencyBar({ lang = "en-IN", dock = false }: { lang?: Lang; dock?: boolean }) {
  const w = words(lang);
  const { setScene } = useScene();
  const [alert, setAlert] = useState<AlertStatus>(null);
  // Who an alert will reach, shown before the tap. Until the first answer arrives the generic question is shown.
  const [recipients, setRecipients] = useState<string[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(false);
  // While a send has just failed, an older alert's calm "acknowledged" or "closed" line and the calm picture must not stay up beside
  // "Could not raise the alert" (finale U2): only the failure, and any still-open alert, are shown.
  const failed = useRef(false);
  failed.current = error;

  const bar = useRef<HTMLElement | null>(null);
  const noBtn = useRef<HTMLButtonElement | null>(null);
  const sosBtn = useRef<HTMLButtonElement | null>(null);
  const wasConfirming = useRef(false);
  // Keyboard and screen-reader focus follows the two-step confirmation: onto the safe answer when it opens, back onto the alert button when it closes.
  useEffect(() => {
    if (confirming) noBtn.current?.focus();
    else if (wasConfirming.current) sosBtn.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  useEffect(() => {
    if (!confirming) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setConfirming(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirming]);

  // Keep the page's bottom padding equal to the bar's real height, so nothing is ever hidden behind it.
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--bar-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const poll = useCallback(async () => {
    try {
      const res = await fetch("/api/alerts/status", { cache: "no-store" });
      if (res.ok) {
        const body = (await res.json()) as { alert: AlertStatus; recipients?: string[] };
        const next = body.alert;
        setAlert(next);
        if (Array.isArray(body.recipients)) setRecipients(body.recipients);
        // The picture follows the real alert: red while it is open, calm once a family member has really acknowledged it.
        // Only a recent alert drives the picture; an old one from an earlier session must not.
        const recent = next ? Date.now() - new Date(next.createdAt).getTime() < 30 * 60_000 : false;
        if (!recent) return;
        if (next?.state === "open" || next?.state === "escalated") setScene("help");
        else if (next?.state === "acknowledged" && !failed.current) setScene("connected");
      }
    } catch {
      /* offline: the last good information stays on screen */
    }
  }, [setScene]);

  // Faster while an alert is open, so the elder sees a real acknowledgement soon after it happens.
  const watching = alert?.state === "open" || alert?.state === "escalated";
  useEffect(() => {
    void poll();
    const t = setInterval(() => document.visibilityState === "visible" && void poll(), watching ? 2500 : 8000);
    return () => clearInterval(t);
  }, [poll, watching, lang]); // lang: a language change re-reads the line at once

  function fail() {
    failed.current = true;
    setError(true);
    setScene("help");
  }

  async function sendAlert() {
    setConfirming(false);
    setError(false);
    try {
      const res = await fetch("/api/alerts", { method: "POST" });
      if (!res.ok) fail();
    } catch {
      fail(); // offline: say it was not sent instead of failing silently
    }
    await poll();
  }

  async function closeAlert() {
    if (!alert) return;
    await fetch(`/api/alerts/${alert.id}/close`, { method: "POST" });
    await poll();
  }

  const open = alert && (alert.state === "open" || alert.state === "escalated");
  const showStatus = alert && (open || !error);
  return (
    <section ref={bar} className="emergency-bar" aria-label={w.emergencyLabel} data-testid="alert-section">
      <div className="emergency-bar-inner flex flex-col gap-1.5">
        <div role="status" aria-live="polite" className="alert-status-wrap" tabIndex={showStatus ? 0 : undefined}>
          {showStatus && (
            <p className="alert-status" data-state={alert.state} data-testid="alert-status" lang={alert.language}>
              {alert.text}
            </p>
          )}
        </div>
        {open && (
          <button type="button" className="btn-secondary alert-close" onClick={() => void closeAlert()} data-testid="alert-close">
            {w.falseAlarm}
          </button>
        )}
        {error && (
          <p role="alert" className="alert-fail">
            {w.alertFail}
          </p>
        )}
        {confirming ? (
          <div className="sos-confirm" role={dock ? "dialog" : "group"} aria-modal={dock ? true : undefined} aria-labelledby="sos-confirm-q" data-testid="sos-confirm" data-dock={dock ? "1" : undefined}>
            {dock && (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="sos-art" src="/illustrations/bite/amma-sos-phone.webp" alt="" width={450} height={562} draggable={false} />
            )}
            <div className="sos-panel">
            <span className="sos-confirm-icon"><Icon name={dock ? "siren" : "bell"} size={dock ? 40 : 24} /></span>
            {(() => {
              const q = recipients === null ? w.alertConfirm : recipients.length ? w.alertConfirmTo.replace("{names}", recipients.join(", ")) : w.alertConfirmNobody;
              // On the dock sheet the first sentence is the headline and the rest (what the family will and will not be told) is plain text; the words are unchanged.
              const cut = dock ? q.search(/[?？]\s/) : -1;
              if (cut < 0) return <p id="sos-confirm-q" className="sos-confirm-q">{q}</p>;
              return (
                <>
                  <p id="sos-confirm-q" className="sos-confirm-q">{q.slice(0, cut + 1)}</p>
                  <p className="sos-confirm-body">{q.slice(cut + 2)}</p>
                </>
              );
            })()}
            <div className="flex gap-2">
              <button type="button" className="sos-btn sos-yes" onClick={() => void sendAlert()} data-testid="sos-yes">
                <Icon name="check" size={22} />
                {w.yesSend}
              </button>
              <button ref={noBtn} type="button" className="sos-btn sos-no" onClick={() => setConfirming(false)}>
                {w.no}
              </button>
            </div>
            {dock && <a href="tel:112" className="sos-112">{w.call112}</a>}
            </div>
          </div>
        ) : (
          <div className="flex gap-2" data-dock={dock ? "1" : undefined}>
            <a href="tel:112" className="call-btn">
              <Icon name="phone" size={22} />
              <span>{w.call112}</span>
            </a>
            {!dock && (
              <button ref={sosBtn} type="button" className="sos-btn" onClick={() => setConfirming(true)} data-testid="sos">
                <Icon name="bell" size={22} />
                <span>{w.alertFamily}</span>
              </button>
            )}
          </div>
        )}
      </div>
      {dock && <ElderNav lang={lang} onSos={() => setConfirming(true)} sosRef={sosBtn} sosOpen={confirming} />}
    </section>
  );
}
