"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Dashboard, MedicationSlot, WellnessItem } from "@/server/care/dashboard";

// How often the page asks "has anything changed?" (a very small request). A change shows up within one poll plus one fetch.
const POLL_MS = 2000;
const POLL_HIDDEN_MS = 10_000;
const STALE_AFTER_MS = 15_000;

type Link = "live" | "retrying" | "stale";
type Gate = null | "consent" | "signed_out";

const SLOT_LABEL: Record<string, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Night" };
const KIND_LABEL: Record<WellnessItem["kind"], string> = { symptom: "Symptom", mood: "Mood", meal: "Meal", sleep: "Sleep", activity: "Activity" };

// What the elder said, in the elder's own short words; the lead only says which kind of thing it was. No emotion is ever inferred.
const KIND_LEAD: Record<WellnessItem["kind"], string> = { symptom: "Mentioned", mood: "In their words", meal: "Had", sleep: "Sleep", activity: "Mentioned" };

function ago(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 3) return "just now";
  if (s < 60) return `${s} seconds ago`;
  const m = Math.round(s / 60);
  return `${m} minute${m === 1 ? "" : "s"} ago`;
}

function dayTabs(today: string) {
  const d = (n: number) => new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10) - n)).toISOString().slice(0, 10);
  return [
    { date: today, label: "Today" },
    { date: d(1), label: "Yesterday" },
    { date: d(2), label: new Date(d(2) + "T00:00:00Z").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) },
  ];
}

export function CaregiverDashboard({ elderName, unnamed = false }: { elderName: string; unnamed?: boolean }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [gate, setGate] = useState<Gate>(null);
  const [link, setLink] = useState<Link>("retrying");
  const [lastOkAt, setLastOkAt] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const dateRef = useRef<string | null>(null);
  const versionRef = useRef<number | null>(null);
  const seenVersion = useRef<number | null>(null);
  const router = useRouter();
  const failures = useRef(0);
  const lastOk = useRef<number | null>(null);
  const reload = useRef(true);

  const load = useCallback(async () => {
    const qs = dateRef.current ? `?date=${dateRef.current}` : "";
    const res = await fetch(`/api/care/dashboard${qs}`, { cache: "no-store" });
    if (res.status === 403) {
      setGate("consent");
      setData(null);
      versionRef.current = null;
      return;
    }
    if (res.status === 401) {
      setGate("signed_out");
      setData(null);
      return;
    }
    if (!res.ok) throw new Error(`dashboard ${res.status}`);
    const next = (await res.json()) as Dashboard;
    setGate(null);
    setData(next);
    versionRef.current = next.version;
    reload.current = false;
  }, []);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const cycle = async () => {
      try {
        const v = await fetch("/api/care/version", { cache: "no-store" });
        if (v.status === 401) {
          setGate("signed_out");
        } else {
          if (!v.ok) throw new Error(`version ${v.status}`);
          const { version } = (await v.json()) as { version: number };
          if (reload.current || version !== versionRef.current) await load();
          // The server-rendered parts (elder name, medicine drafts, contacts) are re-read only when the care feed really changed.
          if (seenVersion.current !== null && version !== seenVersion.current && !(document.activeElement instanceof HTMLInputElement)) router.refresh();
          seenVersion.current = version;
          failures.current = 0;
          lastOk.current = Date.now();
          setLastOkAt(lastOk.current);
          setLink("live");
          setError(null);
        }
      } catch (e) {
        failures.current += 1;
        setError(e instanceof Error ? e.message : "Connection problem");
        const since = lastOk.current === null ? Infinity : Date.now() - lastOk.current;
        setLink(since > STALE_AFTER_MS ? "stale" : "retrying");
      }
      if (!stop) timer = setTimeout(cycle, document.hidden ? POLL_HIDDEN_MS : POLL_MS);
    };
    const wake = () => {
      if (!document.hidden) {
        clearTimeout(timer);
        void cycle();
      }
    };
    document.addEventListener("visibilitychange", wake);
    void cycle();
    const clock = setInterval(() => setTick((n) => n + 1), 1000);
    return () => {
      stop = true;
      clearTimeout(timer);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [load, router]);

  const choose = (d: string) => {
    dateRef.current = d;
    setDate(d);
    reload.current = true;
    void load().catch(() => setError("Could not load that day"));
  };

  async function markSeen() {
    const res = await fetch("/api/care/seen", { method: "POST" });
    if (res.ok) reload.current = true;
  }

  const sinceOk = lastOkAt === null ? null : Date.now() - lastOkAt;
  void tick;
  const statusText =
    gate === "signed_out" ? "Signed out" : link === "live" ? "Live" : link === "retrying" ? "Reconnecting…" : "Not up to date";
  const dotColor = gate === "signed_out" ? "bg-stone-500" : link === "live" ? "bg-emerald-600" : link === "retrying" ? "bg-amber-500" : "bg-red-600";

  return (
    <section aria-label={`${elderName}'s day`} className="flex flex-col gap-4" data-testid="dashboard">
      <div className="flex flex-wrap items-center justify-between gap-2 border-y py-2 text-sm" style={{ borderColor: "var(--line)" }} data-testid="sync-bar">
        <span className="flex items-center gap-2 font-semibold" role="status" data-testid="sync-status">
          <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${dotColor}`} />
          {statusText}
        </span>
        <span className="muted" data-testid="last-updated">
          {sinceOk === null ? "Connecting…" : `Last updated ${ago(sinceOk)}`}
        </span>
      </div>

      {link === "stale" && lastOkAt !== null && (
        <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-red-900" data-testid="stale-warning">
          This page cannot reach the server, so what you see may be out of date (last updated {ago(Date.now() - lastOkAt)}). It will refresh by itself when the connection returns.
        </p>
      )}

      {gate === "consent" && (<>
        <p className="rounded-2xl border border-stone-300 surface-bg p-5" data-testid="consent-pending">
          <span className="st-long">Waiting for {elderName}&apos;s consent. Care records stay private until they agree on their own device. If sharing was switched off, nothing from before is shown.</span><span className="st-short">{unnamed ? <><b>Their voice comes first.</b> Their day will appear here once they choose to share it.</> : <><b>{elderName} is in charge of what you see.</b> Their day will appear here when they choose to share it.</>}</span>
        </p>
        <ul className="st-block fam-preview" aria-label="What will appear here">
          <li><b>Little moments</b> What they choose to share about their day.</li>
          <li><b>Medicines</b> What they say they took. Reported, never verified until you check.</li>
          <li><b>Alerts</b> When they ask for their family, it appears here first.</li>
        </ul>
      </>
      )}
      {gate === "signed_out" && (
        <p role="alert" className="rounded-2xl border border-stone-300 surface-bg p-5" data-testid="signed-out">
          This device was signed out. Open the app again to sign in.
        </p>
      )}
      {gate === null && !data && <p className="rounded-2xl border border-stone-200 surface-bg p-5 muted">Loading {elderName}&apos;s day…</p>}

      {data && (
        <>
          <div role="group" aria-label="Choose a day" className="seg self-start">
            {dayTabs(data.today).map((t) => (
              <button
                key={t.date}
                onClick={() => choose(t.date)}
                aria-pressed={(date ?? data.today) === t.date}
                              >
                {t.label}
              </button>
            ))}
          </div>

          {data.newSince > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-3" style={{ background: "var(--accent-soft)", color: "var(--ink)", borderColor: "var(--lav-2)" }} data-testid="new-updates">
              <span>
                {data.newSince} new {data.newSince === 1 ? "update" : "updates"} since you last looked
              </span>
              <button className="btn-secondary min-h-10 py-1 text-sm" onClick={markSeen}>
                Mark as seen
              </button>
            </div>
          )}

          {!data.assistantConfigured && (
            <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" data-testid="assistant-note">
              AVoiceAway&apos;s voice and understanding services are not set up on this server, so new reports cannot arrive until they are.
            </p>
          )}

          <section aria-labelledby="summary-heading">
            <h2 id="summary-heading" className="group-title">
              {data.date === data.today ? "Today at a glance" : "That day at a glance"}
            </h2>
            <ul className="flex flex-col" data-testid="summary">
              {data.summary.map((line, i) => (
                <li key={i} className={i === data.summary.length - 1 ? "eyebrow mt-2" : "sentence"}>
                  {line}
                </li>
              ))}
            </ul>
            <p className="eyebrow mt-3" data-testid="last-conversation">
              {data.lastConversationAt ? `Last conversation with AVoiceAway: ${new Date(data.lastConversationAt).toLocaleString("en-IN", { timeZone: data.timeZone, hour: "numeric", minute: "2-digit", day: "numeric", month: "short" })}` : "No conversation with AVoiceAway yet."}
            </p>
          </section>

          <div className="cg-cols">
            <section aria-labelledby="wellness-heading">
              <h2 id="wellness-heading" className="group-title mb-3">Little moments</h2>
              {data.wellness === null ? (
                <p className="muted" data-testid="wellness-hidden">{elderName} has chosen not to share wellness notes.</p>
              ) : data.wellness.length === 0 ? (
                <p className="muted" data-testid="wellness-empty">Nothing mentioned {data.date === data.today ? "yet today" : "that day"}.</p>
              ) : (
                <ol className="tl" data-testid="wellness-list">
                  {data.wellness.map((w) => (
                    <li key={w.id}>
                      <time className="font-bold tabular-nums">{w.timeText}</time>
                      <p className="vc-moment"><small>{KIND_LEAD[w.kind]}</small><span lang="und">{w.label}</span></p>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <div><section aria-labelledby="meds-heading">
              <h2 id="meds-heading" className="group-title mb-3">Medicines</h2>
              {data.medications === null ? (
                <p className="muted" data-testid="medication-hidden">{elderName} has chosen not to share medicine reports.</p>
              ) : data.medications.length === 0 ? (
                <p className="muted">No medicines are on the list yet.</p>
              ) : (
                <ul className="flex flex-col gap-4" data-testid="medication-list">
                  {data.medications.map((m) => (
                    <li key={m.id}>
                      <p className="font-semibold">{m.name}</p>
                      <p className="text-sm muted">{m.fullName}</p>
                      <ul className="mt-1 flex flex-col gap-2">
                        {m.slots.map((s) => (
                          <SlotRow key={s.slot} name={m.name} slot={s} />
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <p className="note-box mt-4" data-testid="dashboard-note">{data.note}</p>
            <a className="btn-primary mt-4 w-full" href="/api/care/report?days=7" download data-testid="download-report">Download 7-day care report</a></div>

            
          </div>

          {error && link !== "live" && <p className="text-sm muted">Connection problem: {error}</p>}
        </>
      )}
    </section>
  );
}

function SlotRow({ name, slot }: { name: string; slot: MedicationSlot }) {
  const tone = "";
  const bg = slot.state === "reported_taken" ? "var(--ok-bg)" : slot.state === "reported_not_taken" ? "var(--warn-bg)" : "var(--surface)";
  const label =
    slot.state === "reported_taken" ? `Reported taken at ${slot.timeText}` : slot.state === "reported_not_taken" ? `Reported not taken at ${slot.timeText}` : "No report";
  const icon = slot.state === "reported_taken" ? "✓" : slot.state === "reported_not_taken" ? "✕" : "–";
  return (
    <li className={`rounded-2xl border p-3 ${tone}`} style={{ background: bg, borderColor: "var(--line)" }} data-testid={`slot-${name}-${slot.slot}`} data-state={slot.state}>
      <div className="flex items-start justify-between gap-3">
        <span className="font-medium">
          {SLOT_LABEL[slot.slot]} <span className="text-sm font-normal muted">· due {slot.dueTime}</span>
        </span>
        <span className="text-right font-semibold">
          <span aria-hidden className="mr-1">{icon}</span>
          {label}
        </span>
      </div>
      {slot.state === "no_report" && <p className="mt-1 text-sm muted">Not reported. This does not mean it was missed.</p>}
      {slot.state !== "no_report" && <p className="mt-1 text-sm muted">Told to AVoiceAway by the elder. Not checked.</p>}
      {slot.history.length > 0 && (
        <p className="mt-1 text-sm" data-testid={`correction-${name}-${slot.slot}`}>
          Corrected: {slot.history.map((h) => `${h.status === "taken" ? "taken" : "not taken"} at ${h.timeText}`).join(", then ")}, now {slot.state === "reported_taken" ? "taken" : "not taken"}.
        </p>
      )}
    </li>
  );
}
