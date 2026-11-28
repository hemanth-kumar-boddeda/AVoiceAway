"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Prompt = { id: string; turnId: string; kind: string; text: string; dueAt: string };

/**
 * What Saathi says first (medicine reminders and check-ins) and the switch for Saathi's own initiative.
 * The alert button lives in the always-visible emergency bar. Reminders appear here only while this page is open.
 */
export function AlertsPanel({ proactiveOn }: { proactiveOn: boolean }) {
  const [enabled, setEnabled] = useState(proactiveOn);
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [playNote, setPlayNote] = useState<string | null>(null);
  const reported = useRef(new Set<string>());
  const audio = useRef<HTMLAudioElement | null>(null);

  const poll = useCallback(async () => {
    try {
      const p = await fetch("/api/proactive", { cache: "no-store" });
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
    } catch {
      /* offline: the last good information stays on screen */
    }
  }, []);

  useEffect(() => {
    void poll();
    const t = setInterval(() => document.visibilityState === "visible" && void poll(), 8000);
    return () => clearInterval(t);
  }, [poll]);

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

  return (
    <>
      {prompts.map((p) => (
        <section key={p.id} className="card flex flex-col gap-2" aria-label="Saathi says" data-testid="prompt">
          <p className="chip w-fit">{p.kind === "medicine_reminder" ? "Medicine reminder" : "Daily check-in"}</p>
          <p className="text-2xl font-semibold leading-snug" data-testid="prompt-text">{p.text}</p>
          <button type="button" className="btn-secondary" onClick={() => void hear(p.turnId)} data-testid="prompt-hear">Hear it</button>
          {playNote && <p style={{ color: "var(--alert)" }}>{playNote}</p>}
          <p className="muted text-sm">Say or type your answer in the box above.</p>
        </section>
      ))}

      <section className="card flex flex-col gap-2" aria-labelledby="initiative-heading">
        <h2 id="initiative-heading" className="text-lg font-bold">Reminders</h2>
        <label className="flex items-center gap-3 text-lg" data-testid="proactive-toggle">
          <input type="checkbox" className="h-6 w-6" checked={enabled} onChange={(e) => void toggle(e.target.checked)} />
          Let Saathi remind me and check in on me
        </label>
        <p className="muted text-sm" data-testid="reminder-disclosure">
          Reminders appear only while this page is open on your phone. If it is closed, you will not hear a reminder. Your family is told if you have not answered.
        </p>
      </section>
    </>
  );
}
