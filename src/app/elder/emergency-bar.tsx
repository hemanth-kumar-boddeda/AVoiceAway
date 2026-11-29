"use client";

import { words, type Lang } from "./i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { useScene } from "./scene-art";

type AlertStatus = { id: string; state: string; createdAt: string; text: string } | null;

/**
 * Always on screen, never scrolled away: Call 112 (opens the phone dialer) and the two-tap "alert my family" button.
 * The alert line comes from the server and only changes when evidence arrives. Nothing here says help is coming.
 */
export function EmergencyBar({ lang = "en-IN" }: { lang?: Lang }) {
  const w = words(lang);
  const { setScene } = useScene();
  const [alert, setAlert] = useState<AlertStatus>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        const next = ((await res.json()) as { alert: AlertStatus }).alert;
        setAlert(next);
        // The picture follows the real alert: red while it is open, calm once a family member has really acknowledged it.
        // Only a recent alert drives the picture; an old one from an earlier session must not.
        const recent = next ? Date.now() - new Date(next.createdAt).getTime() < 30 * 60_000 : false;
        if (!recent) return;
        if (next?.state === "open" || next?.state === "escalated") setScene("help");
        else if (next?.state === "acknowledged") setScene("connected");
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
  }, [poll, watching]);

  async function sendAlert() {
    setConfirming(false);
    setError(null);
    try {
      const res = await fetch("/api/alerts", { method: "POST" });
      if (!res.ok) setError(w.alertFail);
    } catch {
      setError(w.alertFail); // offline: say it was not sent instead of failing silently
    }
    await poll();
  }

  async function closeAlert() {
    if (!alert) return;
    await fetch(`/api/alerts/${alert.id}/close`, { method: "POST" });
    await poll();
  }

  const open = alert && (alert.state === "open" || alert.state === "escalated");
  return (
    <section ref={bar} className="emergency-bar" aria-label="Emergency" data-testid="alert-section">
      <div className="emergency-bar-inner flex flex-col gap-2">
        <div role="status" aria-live="polite">
          {alert && (
            <p className="text-base font-semibold leading-snug" data-testid="alert-status">
              {alert.text}
            </p>
          )}
        </div>
        {open && (
          <button type="button" className="btn-secondary min-h-11 py-2 text-base" onClick={() => void closeAlert()} data-testid="alert-close">
            {w.falseAlarm}
          </button>
        )}
        {error && (
          <p role="alert" className="text-base" style={{ color: "var(--bad-ink)" }}>
            {error}
          </p>
        )}
        {confirming ? (
          <div className="flex flex-col gap-2" role="group" aria-labelledby="sos-confirm-q" data-testid="sos-confirm">
            <p id="sos-confirm-q" className="font-semibold">{w.alertConfirm}</p>
            <div className="flex gap-2">
              <button type="button" className="sos-btn" onClick={() => void sendAlert()} data-testid="sos-yes">
                {w.yesSend}
              </button>
              <button ref={noBtn} type="button" className="btn-secondary min-h-14 flex-1" onClick={() => setConfirming(false)}>
                {w.no}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <a href="tel:112" className="call-btn">
              {w.call112}
            </a>
            <button ref={sosBtn} type="button" className="sos-btn" onClick={() => setConfirming(true)} data-testid="sos">
              {w.alertFamily}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
