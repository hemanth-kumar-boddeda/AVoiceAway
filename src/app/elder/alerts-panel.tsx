"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Prompt = { id: string; turnId: string; kind: string; text: string; dueAt: string };
type AlertStatus = { id: string; state: string; createdAt: string; text: string } | null;

/**
 * What Saathi says first (reminders and check-ins), the "alert my family" button, and the true state of an alert.
 * Nothing here says help is coming. The alert line comes from the server and only changes when evidence arrives.
 */
export function AlertsPanel({ proactiveOn }: { proactiveOn: boolean }) {
  const [enabled, setEnabled] = useState(proactiveOn);
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [alert, setAlert] = useState<AlertStatus>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playNote, setPlayNote] = useState<string | null>(null);
  const reported = useRef(new Set<string>());
  const audio = useRef<HTMLAudioElement | null>(null);

  const poll = useCallback(async () => {
    try {
      const [p, a] = await Promise.all([fetch("/api/proactive", { cache: "no-store" }), fetch("/api/alerts/status", { cache: "no-store" })]);
      if (p.ok) {
        const data = (await p.json()) as { enabled: boolean; prompts: Prompt[] };
        setEnabled(data.enabled);
        setPrompts(data.prompts);
        // "Shown" is recorded only after the prompt is really on this screen.
        for (const pr of data.prompts) {
          if (!reported.current.has(pr.id)) {
            reported.current.add(pr.id);
            void fetch(`/api/proactive/${pr.id}/shown`, { method: "POST" });
          }
        }
      }
      if (a.ok) setAlert(((await a.json()) as { alert: AlertStatus }).alert);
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
    const res = await fetch("/api/alerts", { method: "POST" });
    if (!res.ok) setError("Could not raise the alert. Please call 112 or someone near you.");
    await poll();
  }

  async function closeAlert() {
    if (!alert) return;
    await fetch(`/api/alerts/${alert.id}/close`, { method: "POST" });
    await poll();
  }

  async function hear(turnId: string) {
    setPlayNote(null);
    try {
      audio.current ??= new Audio();
      audio.current.src = `/api/voice/tts?turn=${encodeURIComponent(turnId)}`;
      await audio.current.play();
    } catch {
      setPlayNote("Saathi could not speak this. You can read it above.");
    }
  }

  async function toggle(next: boolean) {
    setEnabled(next);
    await fetch("/api/proactive", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled: next }) });
    await poll();
  }

  const open = alert && (alert.state === "open" || alert.state === "escalated");
  return (
    <>
      {prompts.map((p) => (
        <section key={p.id} className="card flex flex-col gap-2" aria-label="Saathi says" data-testid="prompt">
          <p className="text-sm text-stone-700">{p.kind === "medicine_reminder" ? "Medicine reminder" : "Daily check-in"}</p>
          <p className="text-xl font-semibold" data-testid="prompt-text">{p.text}</p>
          <button type="button" className="btn-secondary" onClick={() => void hear(p.turnId)} data-testid="prompt-hear">Hear it</button>
          {playNote && <p className="text-amber-900">{playNote}</p>}
          <p className="text-sm text-stone-700">Say or type your answer in the box above.</p>
        </section>
      ))}

      <section className="card flex flex-col gap-3" aria-labelledby="alert-heading" data-testid="alert-section">
        <h2 id="alert-heading" className="text-lg font-bold">Alert my family</h2>
        {alert && (
          <p role="status" className="text-xl font-semibold" data-testid="alert-status">{alert.text}</p>
        )}
        {!confirming ? (
          <button type="button" className="btn bg-amber-700 text-xl text-white hover:bg-amber-800" onClick={() => setConfirming(true)} data-testid="sos">
            Alert my family
          </button>
        ) : (
          <div className="flex flex-col gap-2" data-testid="sos-confirm">
            <p className="font-semibold">Send an alert to your family now?</p>
            <button type="button" className="btn bg-amber-700 text-white hover:bg-amber-800" onClick={() => void sendAlert()} data-testid="sos-yes">Yes, send it</button>
            <button type="button" className="btn-secondary" onClick={() => setConfirming(false)}>No</button>
          </div>
        )}
        {open && (
          <button type="button" className="btn-secondary" onClick={() => void closeAlert()} data-testid="alert-close">It was a false alarm</button>
        )}
        {error && <p role="alert" className="text-red-900">{error}</p>}
        <p className="text-sm text-stone-700">This tells your family through the app, and by text or call if they set up a phone. It does not call 112 or any emergency service. For that, press Call 112.</p>
      </section>

      <label className="flex items-center gap-3 text-lg" data-testid="proactive-toggle">
        <input type="checkbox" className="h-6 w-6" checked={enabled} onChange={(e) => void toggle(e.target.checked)} />
        Let Saathi remind me and check in on me
      </label>
    </>
  );
}
