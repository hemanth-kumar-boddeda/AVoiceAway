"use client";

import { words, type Lang } from "./i18n";
import { useCallback, useEffect, useRef, useState } from "react";

type Prompt = { id: string; turnId: string; kind: string; text: string; dueAt: string };

/**
 * What AVoiceAway says first (medicine reminders and check-ins) and the switch for AVoiceAway's own initiative.
 * The alert button lives in the always-visible emergency bar. Reminders appear here only while this page is open.
 */
export function AlertsPanel({ proactiveOn, lang = "en-IN", part }: { proactiveOn: boolean; lang?: Lang; part: "prompts" | "settings" }) {
  const w = words(lang);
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
        // "Shown" is recorded only after the prompt is really on this screen, so only the home screen reports it.
        for (const pr of part === "prompts" ? data.prompts : []) {
          if (!reported.current.has(pr.id)) {
            reported.current.add(pr.id);
            void fetch(`/api/proactive/${pr.id}/shown`, { method: "POST" });
          }
        }
      }
    } catch {
      /* offline: the last good information stays on screen */
    }
  }, [part]);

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
      setPlayNote("AVoiceAway could not speak this. You can read it above.");
    }
  }

  async function toggle(next: boolean) {
    setEnabled(next);
    await fetch("/api/proactive", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled: next }) });
    await poll();
  }

  return (
    part === "prompts" ? (
    <>
      {prompts.map((p) => (
        <section key={p.id} className="exchange flex flex-col gap-2" aria-label="AVoiceAway says" data-testid="prompt">
          <p className="chip w-fit">{p.kind === "medicine_reminder" ? w.medReminder : w.checkIn}</p>
          <p className="text-xl font-semibold leading-snug" data-testid="prompt-text">{p.text}</p>
          <button type="button" className="btn-secondary" onClick={() => void hear(p.turnId)} data-testid="prompt-hear">{w.hearIt}</button>
          {playNote && <p style={{ color: "var(--warn-ink)" }}>{playNote}</p>}
          <p className="muted text-sm">{w.answerHint}</p>
        </section>
      ))}

    </>
    ) : (
      <section className="flex flex-col gap-2" aria-labelledby="initiative-heading">
        <h2 id="initiative-heading" className="text-lg font-bold">{w.remindersHeading}</h2>
        <label className="flex items-center gap-3 text-lg" data-testid="proactive-toggle">
          <input type="checkbox" className="h-6 w-6" checked={enabled} onChange={(e) => void toggle(e.target.checked)} />
          {w.remindToggle}
        </label>
        <p className="muted text-sm" data-testid="reminder-disclosure">
          {w.reminderDisclosure}
        </p>
      </section>
    )
  );
}
