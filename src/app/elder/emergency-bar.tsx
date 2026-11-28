"use client";

import { words, type Lang } from "./i18n";
import { useCallback, useEffect, useRef, useState } from "react";

type AlertStatus = { id: string; state: string; createdAt: string; text: string } | null;

/**
 * Always on screen, never scrolled away: Call 112 (opens the phone dialer) and the two-tap "alert my family" button.
 * The alert line comes from the server and only changes when evidence arrives. Nothing here says help is coming.
 */
export function EmergencyBar({ lang = "en-IN" }: { lang?: Lang }) {
  const w = words(lang);
  const [alert, setAlert] = useState<AlertStatus>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bar = useRef<HTMLElement | null>(null);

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
      if (res.ok) setAlert(((await res.json()) as { alert: AlertStatus }).alert);
    } catch {
      /* offline: the last good information stays on screen */
    }
  }, []);

  useEffect(() => {
    void poll();
    const t = setInterval(() => document.visibilityState === "visible" && void poll(), 8000);
    return () => clearInterval(t);
  }, [poll]);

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
        {alert && (
          <p role="status" className="text-base font-semibold leading-snug" data-testid="alert-status">
            {alert.text}
          </p>
        )}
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
          <div className="flex flex-col gap-2" data-testid="sos-confirm">
            <p className="font-semibold">{w.alertConfirm}</p>
            <div className="flex gap-2">
              <button type="button" className="sos-btn" onClick={() => void sendAlert()} data-testid="sos-yes">
                {w.yesSend}
              </button>
              <button type="button" className="btn-secondary min-h-14 flex-1" onClick={() => setConfirming(false)}>
                {w.no}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <a href="tel:112" className="call-btn">
              {w.call112}
            </a>
            <button type="button" className="sos-btn" onClick={() => setConfirming(true)} data-testid="sos">
              {w.alertFamily}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
