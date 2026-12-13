"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArtMedicine } from "@/app/ui/art";
import type { CheckinChoice, DaySlot, MyDay } from "@/server/care/my-day";
import { words, type Lang } from "./i18n";

const SLOT_KEY = { morning: "slotMorning", afternoon: "slotAfternoon", evening: "slotEvening", night: "slotNight" } as const;
const FEEL: { choice: CheckinChoice; key: "feelGood" | "feelTired" | "feelUnwell" }[] = [
  { choice: "good", key: "feelGood" },
  { choice: "tired", key: "feelTired" },
  { choice: "unwell", key: "feelUnwell" },
];

/**
 * The elder's day from records that already exist. Plain text and big buttons: no model call, no navigation. "Listen" uses
 * the phone's own speech (free, offline); if the phone has no voice for the language it says so instead of staying silent.
 */
export function MyDayPanel({ day, lang }: { day: MyDay; lang: Lang }) {
  const w = words(lang);
  const router = useRouter();
  const [feeling, setFeeling] = useState<CheckinChoice | null>(day.feeling);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const stateText = (s: DaySlot["state"]) => ({ reported_taken: w.dayTaken, reported_not_taken: w.dayNotTaken, later: w.dayLater, not_told_yet: w.dayNotTold })[s];
  const lines = day.slots.map((s) => `${w[SLOT_KEY[s.slot]]}${s.dueTime ? ` ${s.dueTime}` : ""}: ${s.medication}. ${stateText(s.state)}.`);

  function listen() {
    setNote(null);
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    const base = lang.slice(0, 2);
    if (!synth || !synth.getVoices().some((v) => v.lang.toLowerCase().startsWith(base))) return setNote(w.dayListenOff);
    synth.cancel();
    const u = new SpeechSynthesisUtterance([w.dayHeading, ...(lines.length ? lines : [w.dayNone])].join(" "));
    u.lang = lang;
    u.rate = 0.9;
    synth.speak(u);
  }

  async function checkin(choice: CheckinChoice) {
    setBusy(true);
    try {
      const res = await fetch("/api/myday/checkin", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ choice }) });
      if (res.ok) {
        setFeeling(choice);
        setNote(choice === "unwell" ? `${w.feelSaved} ${w.feelUnwellNote}` : w.feelSaved);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="myday-heading" lang={lang} data-testid="my-day">
      <h2 id="myday-heading" className="sr-only">{w.dayHeading}</h2>
      <span id="medicines" className="anchor" />
      {lines.length === 0 ? (
        <div className="day-empty" data-testid="myday-empty">
          <ArtMedicine />
          <p>{w.dayNone}</p>
        </div>
      ) : (
        <ol className="timeline" data-testid="myday-list">
          {day.slots.map((s, i) => (
            <li key={`${s.medication}-${s.slot}-${i}`} data-state={s.state}>
              <span className="tl-mark" aria-hidden="true"><StateIcon state={s.state} /></span>
              <span className="tl-body">
                <span className="tl-when">{w[SLOT_KEY[s.slot]]}{s.dueTime ? ` · ${s.dueTime}` : ""}</span>
                <b lang="und" className="tl-what">{s.medication}</b>
                <span className="tl-state">{stateText(s.state)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      <button type="button" className="btn-secondary" onClick={listen} data-testid="myday-listen">{w.dayListen}</button>
      <div id="feeling" role="group" aria-labelledby="myday-ask" className="flex flex-col gap-2">
        <p id="myday-ask" className="font-semibold">{w.dayAsk}</p>
        <div className="flex flex-wrap gap-2">
          {FEEL.map(({ choice, key }) => (
            <button key={choice} type="button" disabled={busy} aria-pressed={feeling === choice} className="btn-secondary" data-testid={`feel-${choice}`} onClick={() => void checkin(choice)}>
              {w[key]}
            </button>
          ))}
        </div>
      </div>
      <p role="status" className="text-base" data-testid="myday-note">{note}</p>
      <p className="muted text-sm">{w.dayNote}</p>
    </section>
  );
}

/** One line-icon set for the timeline: told taken, told not taken, still to come, nothing told yet. The words beside it carry the meaning; the icon never stands alone. */
function StateIcon({ state }: { state: DaySlot["state"] }) {
  const d = state === "reported_taken" ? "M5 12.5 10 17.5 19 7" : state === "reported_not_taken" ? "M6 12h12" : state === "later" ? "M12 7v5l3 2" : "M12 12h.01";
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      {state === "later" && <circle cx="12" cy="12" r="8" />}
      <path d={d} />
    </svg>
  );
}
