"use client";

import type { FeedItem } from "@/server/experience";

export type Feed = {
  items: FeedItem[];
  lastId: number;
  profile: { name: string | null; age: number | null; language: string | null; voice: string; address: string; onboarded: boolean; step: string | null };
  memories: { kind: string; label: string; value: string }[];
  drafts: { heardName: string; heardSlots: string[]; status: string }[];
  medicines: { name: string; doseText: string }[];
  sharing: boolean;
  alert: { state: string; acknowledged: boolean } | null;
};

const SKIP = new Set(["Speech received", "Reply prepared"]);
const last = (items: FeedItem[], f: (i: FeedItem) => boolean) => [...items].reverse().find(f) ?? null;

/** One line of the ledger. The key is the value, so a new value replays the reveal; an empty line stays quiet. */
function Line({ n, label, value, note, tone, testid }: { n: number; label: string; value: string | null; note?: string | null; tone?: string; testid?: string }) {
  return (
    <li className="ci-line" data-filled={Boolean(value)} data-tone={tone} data-testid={testid}>
      <span className="ci-n" aria-hidden="true">{n}</span>
      <div>
        <small>{label}</small>
        {value ? <b key={value} className="ci-val">{value}</b> : null}
        {value && note && <em key={note}>{note}</em>}
      </div>
    </li>
  );
}

export function CarePanel({ feed, items, compact = false }: { feed: Feed | null; items: FeedItem[]; compact?: boolean }) {
  const p = feed?.profile;
  const drafts = feed?.drafts.filter((d) => d.status === "draft") ?? [];
  const language = p && (p.onboarded || (p.step && p.step !== "language")) ? p.language : null;
  const understood = last(items, (i) => (i.stage === "understand" || i.stage === "confirm") && !i.title.startsWith("Language") && !SKIP.has(i.title));
  const confirmed = p?.name ? [p.name, p.age != null ? `${p.age} years` : null].filter(Boolean).join(" · ") : null;
  const recorded = last(items, (i) => i.stage === "record");
  // Only moments where family is asked to act or has acted; a device being paired is not a caregiver action.
  const connect = last(items, (i) => i.stage === "connect" && !i.title.startsWith("A device") && !i.title.startsWith("Family contact"));
  const al = feed?.alert;
  const action = al && !al.acknowledged && al.state === "open" ? "Acknowledge the alert, then call" : drafts.length ? `Verify ${drafts[0].heardName} against the prescription` : null;
  const newest = last(items, (i) => !SKIP.has(i.title) && !i.title.startsWith("A device") && !i.title.startsWith("Family contact"));
  const mem = feed?.memories.length ? feed.memories[feed.memories.length - 1] : null;
  const remembered = mem ? (mem.kind === "family" ? `${mem.label}: ${mem.value}` : mem.label) : null;
  // The same event repeated back to back reads as one line with a count, so the stream shows what changed rather than one fact four times.
  const stream = [...items]
    .reverse()
    .filter((i) => !SKIP.has(i.title))
    .reduce<{ it: FeedItem; n: number }[]>((acc, it) => {
      const lastLine = acc[acc.length - 1];
      if (lastLine && lastLine.it.title === it.title) lastLine.n += 1;
      else acc.push({ it, n: 1 });
      return acc;
    }, [])
    .slice(0, 4);
  const tone = al && !al.acknowledged && al.state === "open" ? "alert" : newest?.stage ?? "idle";

  if (compact) {
    // The same feed, shown as the five-step chain. A step stays "Waiting" until its real event exists; nothing is filled in ahead of time.
    const heard = last(items, (i) => i.stage === "listen");
    const steps = [
      { id: "heard", label: "Heard", value: heard?.title ?? null },
      { id: "understood", label: "Understood", value: understood?.title ?? null },
      { id: "confirmed", label: "Confirmed", value: confirmed },
      { id: "recorded", label: "Recorded", value: recorded?.title ?? null },
      { id: "family", label: "Family action", value: action ?? (connect ? connect.title : null) },
    ];
    return (
      <section className="ci-compact" data-tone={tone} aria-label="Care Intelligence" data-testid="care-intel">
        <header className="ci-c-head">
          <h2>Care Intelligence</h2>
          <span className="xp-live"><i />Live</span>
          <p className="ci-c-now" aria-live="polite" data-testid="care-now-compact">{newest ? newest.title : "Ready when you are"}</p>
        </header>
        <ol className="ci-chain" data-testid="care-chain">
          {steps.map((s) => (
            <li key={s.id} data-filled={Boolean(s.value)} data-step={s.id}>
              <small>{s.label}</small>
              <b>{s.value ?? "Waiting"}</b>
            </li>
          ))}
        </ol>
        <details className="ci-more" data-testid="care-more">
          <summary>All validated events</summary>
          <CarePanel feed={feed} items={items} />
        </details>
      </section>
    );
  }

  return (
    <div className="ci" data-tone={tone}>
      <header className="ci-head">
        <div>
          <h2>Care Intelligence</h2>
          <p>What was understood, saved and handed to family</p>
        </div>
        <span className="xp-live"><i />Live</span>
      </header>

      <div className="ci-now" aria-live="polite" data-testid="care-now">
        {newest ? <p key={`${newest.id}-${newest.title}`}>{newest.title}</p> : <p data-empty="true">Ready when you are</p>}
      </div>

      <ol className="ci-ledger" data-testid="care-profile">
        <Line n={1} label="Language chosen" value={language} note={language ? "Stays for the whole conversation" : null} tone="understand" />
        <Line n={2} label="Remembered, with permission" value={remembered} note={remembered ? "Used to make the next conversation personal" : null} tone="record" />
        <Line n={3} label="Understood" value={understood?.title ?? null} tone="confirm" />
        <Line n={4} label="Confirmed by the elder" value={confirmed} note={feed?.memories.length ? `${feed.memories.length} remembered with permission` : null} tone="record" />
        <Line n={5} label="Sharing permission" value={feed ? (feed.sharing ? "Family may see shared records" : "Private to the elder") : null} note={feed?.sharing ? "Elder can withdraw at any time" : "Family sees nothing yet"} tone="connect" testid="care-sharing" />
        <Line n={6} label="Recorded" value={recorded?.title ?? null} tone="record" />
        <Line n={7} label="Family action" value={action ?? (connect ? connect.title : null)} note={action ? "Required before reminders can run" : null} tone="alert" />
      </ol>

      {feed?.medicines.length ? (
        <p className="ci-meds" data-testid="care-medicines">
          {feed.medicines.map((m) => `${m.name} ${m.doseText}`).join(" · ")} <span>verified by a caregiver</span>
        </p>
      ) : null}

      <div className="ci-stream" data-testid="care-stream" aria-live="polite">
        <ol>
          {stream.map(({ it, n }, i) => (
            <li key={`${it.id}-${i}`} data-tone={it.tone}>
              <i /> <span>{it.title}</span>{n > 1 && <b className="ci-x"> ×{n}</b>}
            </li>
          ))}
        </ol>
      </div>
      <p className="xp-note">Events only. Never the words spoken or the model’s reasoning.</p>
    </div>
  );
}
