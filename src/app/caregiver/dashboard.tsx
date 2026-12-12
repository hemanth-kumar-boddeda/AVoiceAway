"use client";
/* eslint-disable @next/next/no-img-element -- small decorative WebP illustrations, already sized */

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Dashboard, MedicationSlot, WellnessItem } from "@/server/care/dashboard";
import { Icon } from "../ui/glyph";
import { MedicineForm } from "./contacts-panel";

// How often the page asks "has anything changed?" (a very small request). A change shows up within one poll plus one fetch.
const POLL_MS = 2000;
const POLL_HIDDEN_MS = 10_000;
const STALE_AFTER_MS = 15_000;

type Link = "live" | "retrying" | "stale";
type Gate = null | "consent" | "signed_out";

const SLOT_LABEL: Record<string, string> = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", night: "Night" };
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

/** Three real stages, as a slim bar: a dot and a title each, details on hover or focus. A stage is "done" only when the application state says so. */
function ConnectionStages({ paired, setupDone, consent }: { paired: boolean; setupDone: boolean; consent: boolean }) {
  const stages = [
    { label: "Device paired", done: paired, tip: paired ? "Her phone is paired to this family screen." : "Waiting for her phone to enter the pairing code." },
    { label: "Elder setup", done: setupDone, tip: setupDone ? "She has chosen a language and said her name." : "She chooses a language and says her name on her own phone." },
    { label: "Sharing consent", done: consent, tip: consent ? "She agreed to share medicines and how she feels. She can stop at any time." : "Care records stay private until she agrees. Emergency alerts never wait for this." },
  ];
  const current = stages.findIndex((x) => !x.done);
  return (
    <ol className="fam-stages" aria-label="Connection progress">
      {stages.map((x, i) => (
        <li key={x.label} tabIndex={0} data-state={x.done ? "done" : i === current ? "now" : "next"} aria-current={i === current ? "step" : undefined}>
          <span className="fam-stage-dot" aria-hidden="true">{x.done ? <Icon name="check" size={12} /> : i + 1}</span>
          <span className="fam-stage-name">{x.label}</span>
          <span className="fam-stage-tip" role="tooltip">{x.tip}</span>
        </li>
      ))}
    </ol>
  );
}

export function CaregiverDashboard({ elderName, unnamed = false, paired = false, setupDone = false, initial = "?", ageYears = null, language = null }: { elderName: string; unnamed?: boolean; paired?: boolean; setupDone?: boolean; initial?: string; ageYears?: number | null; language?: string | null }) {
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
          const { version } = (await v.json()) as { version: number | null };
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
  const tone = gate === "signed_out" ? "off" : link;
  const isToday = data ? data.date === data.today : true;
  // Real counts from the records shown below; nothing here is estimated or scored.
  const slots = data?.medications?.flatMap((m) => m.slots) ?? [];
  const reported = slots.filter((s) => s.state !== "no_report").length;
  const lastTalk = data?.lastConversationAt ? new Date(data.lastConversationAt).toLocaleString("en-IN", { timeZone: data.timeZone, hour: "numeric", minute: "2-digit", day: "numeric", month: "short" }) : null;

  return (
    <section id="family-day" aria-label={`${elderName}'s day`} className="fam-day" data-testid="dashboard">
      <header className="fam-dayhead">
        <div className="fam-sync" data-testid="sync-bar" data-tone={tone}>
          <span className="fam-sync-state" role="status" data-testid="sync-status">
            <span aria-hidden className="fam-dot" />
            {statusText}
          </span>
          <span className="muted" data-testid="last-updated">
            {sinceOk === null ? "Connecting…" : `Last updated ${ago(sinceOk)}`}
          </span>
        </div>
        {data && (
          <div role="group" aria-label="Choose a day" className="seg fam-days">
            {dayTabs(data.today).map((t) => (
              <button key={t.date} onClick={() => choose(t.date)} aria-pressed={(date ?? data.today) === t.date}>
                {t.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {link === "stale" && lastOkAt !== null && (
        <p role="alert" className="fam-banner" data-tone="bad" data-testid="stale-warning">
          <Icon name="wifiOff" size={22} />
          <span>This page cannot reach the server, so what you see may be out of date (last updated {ago(Date.now() - lastOkAt)}). It will refresh by itself when the connection returns.</span>
        </p>
      )}


      {(gate === "consent" || data) && <ConnectionStages paired={paired} setupDone={setupDone} consent={gate !== "consent"} />}
      {gate === "consent" && (
        <p className="fam-panel fam-gate-text" data-testid="consent-pending-panel">
          <span data-testid="consent-pending">
            {setupDone ? <>Waiting for {elderName}&apos;s consent. </> : <>The setup happens on {unnamed ? "their" : `${elderName}'s`} own phone: they choose a language, say their name, and decide what to share. </>}
            Medicines and little moments appear here once they agree. Emergency alerts never wait for this.
          </span>
        </p>
      )}
      {gate === "signed_out" && (
        <p role="alert" className="fam-panel" data-testid="signed-out">
          This device was signed out. Open the app again to sign in.
        </p>
      )}
      {gate === null && !data && <p className="fam-panel muted fam-loading">{unnamed ? "Loading your family’s day…" : <>Loading {elderName}&apos;s day…</>}</p>}

      {data && (
        <>
          {data.newSince > 0 && (
            <div className="fam-banner" data-tone="info" data-testid="new-updates">
              <Icon name="chat" size={22} />
              <span className="flex-1">
                {data.newSince} new {data.newSince === 1 ? "update" : "updates"} since you last looked
              </span>
              <button className="btn-secondary min-h-11 py-1 text-sm" onClick={markSeen}>
                Mark as seen
              </button>
            </div>
          )}

          {!data.assistantConfigured && (
            <p className="fam-banner" data-tone="warn" data-testid="assistant-note">
              <Icon name="globe" size={22} />
              <span>AVoiceAway&apos;s voice and understanding services are not set up on this server, so new reports cannot arrive until they are.</span>
            </p>
          )}

          <section aria-labelledby="summary-heading" className="fam-hero" data-pane="today" data-testid="elder-hero">
            <div className="fam-hero-id">
              <span className="fam-hero-avatar" aria-hidden="true" data-live={link === "live" ? "1" : undefined}>{initial}</span>
              <div className="min-w-0">
                <p className="fam-hero-name">{unnamed ? "Your family" : elderName}</p>
                <p className="fam-hero-meta">{[ageYears ? `${ageYears} years` : null, language ? `Speaks ${language}` : null, paired ? "Phone paired" : "No phone paired yet"].filter(Boolean).join(" · ")}</p>
              </div>
              <span className="fam-chip" data-on={data.sharing.active}><Icon name={data.sharing.active ? "shield" : "lock"} size={16} />{data.sharing.active ? "Sharing on" : "Sharing off"}</span>
            </div>
            <h2 id="summary-heading" className="sr-only">
              {isToday ? "Today at a glance" : "That day at a glance"}
            </h2>
            <ul className="fam-summary-lines" data-testid="summary">
              {data.summary.map((line, i) => (
                <li key={i} className={i === data.summary.length - 1 ? "fam-fine" : "fam-sentence"}>
                  {line}
                </li>
              ))}
            </ul>
            <dl className="fam-facts">
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/illustrations/medicine.webp" alt="" width={40} height={40} />
                <dt>Medicine reports</dt>
                <dd>{data.medications === null ? "Not shared" : slots.length === 0 ? "No medicines listed" : reported === 0 ? `None of ${slots.length} doses reported yet` : <><b>{reported}</b> of {slots.length} doses reported</>}</dd>
              </div>
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/illustrations/phone.webp" alt="" width={40} height={40} />
                <dt>Last conversation</dt>
                <dd data-testid="last-conversation">{lastTalk ? <>Last conversation with AVoiceAway: <b>{lastTalk}</b></> : "No conversation with AVoiceAway yet."}</dd>
              </div>
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/illustrations/heart.webp" alt="" width={40} height={40} />
                <dt>Little moments</dt>
                <dd>{data.wellness === null ? "Not shared" : data.wellness.length === 0 ? `None ${isToday ? "yet today" : "that day"}` : <><b>{data.wellness.length}</b> {data.wellness.length === 1 ? "note" : "notes"} {isToday ? "today" : "that day"}</>}</dd>
              </div>
            </dl>
          </section>

          <div className="fam-cols">
            <section aria-labelledby="meds-heading" className="fam-panel" data-pane="meds">
              <h2 id="meds-heading" className="fam-h2"><img src="/illustrations/medicine.webp" alt="" width={36} height={36} />Medicines</h2>
              {data.medications !== null && (
                <details className="add-medicine" data-testid="add-medicine">
                  <summary className="btn-primary" style={{ display: "inline-flex", cursor: "pointer" }}>Add a medicine</summary>
                  <div className="pt-3"><MedicineForm /></div>
                </details>
              )}
              {data.medications === null ? (
                <p className="muted" data-testid="medication-hidden">{elderName} has chosen not to share medicine reports.</p>
              ) : data.medications.length === 0 ? (
                <p className="muted">No medicines are on the list yet.</p>
              ) : (
                <ul className="fam-meds" data-testid="medication-list">
                  {data.medications.map((m) => (
                    <li key={m.id}>
                      <p className="fam-med-name"><Icon name="pill" size={18} />{m.name}</p>
                      <p className="fam-med-full">{m.fullName}</p>
                      <ul className="fam-slots">
                        {m.slots.map((s) => (
                          <SlotRow key={s.slot} name={m.name} slot={s} />
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              )}
              <p className="note-box fam-note" data-testid="dashboard-note">{data.note}</p>
              <a className="btn-secondary fam-download" href="/api/care/report?days=7" download data-testid="download-report"><Icon name="download" size={20} />Download 7-day care report</a>
            </section>

            <div className="flex flex-col gap-5">
              <section aria-labelledby="wellness-heading" className="fam-panel" data-pane="today">
                <h2 id="wellness-heading" className="fam-h2"><img src="/illustrations/heart.webp" alt="" width={36} height={36} />Little moments</h2>
                {data.wellness === null ? (
                  <p className="muted" data-testid="wellness-hidden">{elderName} has chosen not to share wellness notes.</p>
                ) : data.wellness.length === 0 ? (
                  <p className="fam-empty" data-testid="wellness-empty"><Icon name="heart" size={20} />Nothing mentioned {isToday ? "yet today" : "that day"}. What {elderName} chooses to share about meals, sleep and how they feel appears here, in their words.</p>
                ) : (
                  <ol className="fam-tl" data-testid="wellness-list">
                    {data.wellness.map((w) => (
                      <li key={w.id}>
                        <time className="fam-tl-time">{w.timeText}</time>
                        <p className="vc-moment" data-kind={w.kind}><small>{KIND_LEAD[w.kind]}</small><span lang="und">{w.label}</span></p>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <section aria-labelledby="sharing-heading" className="fam-panel" data-pane="sharing" data-testid="sharing-panel">
                <h2 id="sharing-heading" className="fam-h2"><img src="/illustrations/privacy.webp" alt="" width={36} height={36} />What {elderName} shares</h2>
                <ul className="fam-perms">
                  <li data-on={data.sharing.active}><Icon name={data.sharing.active ? "shield" : "lock"} size={20} /><span>Sharing with family</span><b>{data.sharing.active ? "On" : "Off"}</b></li>
                  <li data-on={data.medications !== null}><Icon name="pill" size={20} /><span>Medicine reports</span><b>{data.medications !== null ? "Shared" : "Not shared"}</b></li>
                  <li data-on={data.wellness !== null}><Icon name="heart" size={20} /><span>Wellness notes</span><b>{data.wellness !== null ? "Shared" : "Not shared"}</b></li>
                  <li data-on="false"><Icon name="chat" size={20} /><span>Conversations</span><b>Never shared</b></li>
                </ul>
                <p className="fam-fine">{elderName} chooses this on their own phone and can change it at any time.</p>
              </section>
            </div>
          </div>

          {error && link !== "live" && <p className="text-sm muted">Connection problem: {error}</p>}
        </>
      )}
    </section>
  );
}

function SlotRow({ name, slot }: { name: string; slot: MedicationSlot }) {
  const label =
    slot.state === "reported_taken" ? `Reported taken at ${slot.timeText}` : slot.state === "reported_not_taken" ? `Reported not taken at ${slot.timeText}` : "No report";
  return (
    <li className="fam-slot" data-testid={`slot-${name}-${slot.slot}`} data-state={slot.state}>
      <span className="fam-slot-mark" aria-hidden="true"><Icon name={slot.state === "reported_taken" ? "check" : slot.state === "reported_not_taken" ? "x" : "clock"} size={18} /></span>
      <div className="fam-slot-body">
        <p className="fam-slot-head">
          <span>{SLOT_LABEL[slot.slot]} <span className="muted">· due {slot.dueTime}</span></span>
          <b>{label}</b>
        </p>
        {slot.state === "no_report" && <p className="fam-slot-sub">Not reported. This does not mean it was missed.</p>}
        {slot.state !== "no_report" && <p className="fam-slot-sub">Told to AVoiceAway by the elder. Not checked.</p>}
        {slot.history.length > 0 && (
          <p className="fam-slot-sub" data-testid={`correction-${name}-${slot.slot}`}>
            Corrected: {slot.history.map((h) => `${h.status === "taken" ? "taken" : "not taken"} at ${h.timeText}`).join(", then ")}, now {slot.state === "reported_taken" ? "taken" : "not taken"}.
          </p>
        )}
      </div>
    </li>
  );
}
