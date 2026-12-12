"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../ui/glyph";

type Live = { id: string; source: string; createdAt: string };

/** Always mounted on the caregiver page (every view): an open emergency alert is shown at once, with sound, vibration and, if permitted, a system notice.
 * It polls the same /api/alerts the alerts view uses, every 2 s while the page is visible. In-app only: no push to a closed app, no SMS or call. */
export function SosBanner() {
  const [live, setLive] = useState<Live[]>([]);
  const told = useRef(new Set<string>());
  useEffect(() => {
    const beep = () => {
      try {
        const ctx = new AudioContext();
        const o = ctx.createOscillator();
        o.frequency.value = 880;
        o.connect(ctx.destination);
        o.start();
        o.stop(ctx.currentTime + 0.35);
        setTimeout(() => void ctx.close(), 500);
      } catch { /* sound is a bonus; the banner is the notice */ }
    };
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      const res = await fetch("/api/alerts", { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const body = (await res.json()) as { alerts: (Live & { state: string })[] };
      const open = body.alerts.filter((a) => a.state === "open" || a.state === "escalated");
      setLive(open);
      for (const a of open) {
        if (told.current.has(a.id)) continue;
        told.current.add(a.id);
        navigator.vibrate?.([300, 150, 300, 150, 600]);
        beep();
        if ("Notification" in window && Notification.permission === "granted") new Notification("Emergency alert", { body: "Your family member pressed the alert button.", tag: a.id, requireInteraction: true });
      }
    };
    // Browsers only allow the permission prompt after a tap: ask on the first one.
    const ask = () => { if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission(); };
    document.addEventListener("pointerdown", ask, { once: true });
    void poll();
    const t = setInterval(() => void poll(), 2000);
    const wake = () => void poll();
    document.addEventListener("visibilitychange", wake);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", wake); };
  }, []);
  if (live.length === 0) return null;
  return (
    <div className="sos-banner" role="alert" data-testid="sos-banner">
      <Icon name="bell" size={26} />
      <p>
        <b>{live.length === 1 ? "Emergency alert" : `${live.length} emergency alerts`}</b>
        <span>{live[0].source === "sos_button" ? "The alert button was pressed." : "Urgent help was asked for by voice."} Please call them now; if you cannot reach them, call 112.</span>
      </p>
      <a className="btn-primary" href="#alerts-heading">View alert</a>
    </div>
  );
}
