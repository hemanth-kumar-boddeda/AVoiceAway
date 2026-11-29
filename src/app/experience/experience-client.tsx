"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FeedItem, Stage } from "@/server/experience";

type Feed = {
  items: FeedItem[];
  lastId: number;
  profile: { name: string | null; age: number | null; language: string | null; voice: string; address: string; onboarded: boolean; step: string | null };
  memories: { kind: string; label: string; value: string }[];
  drafts: { heardName: string; heardSlots: string[]; status: string }[];
  medicines: { name: string; doseText: string }[];
  sharing: boolean;
  alert: { state: string; acknowledged: boolean } | null;
};

const STAGES: { id: Stage; label: string; hint: string }[] = [
  { id: "listen", label: "Listen", hint: "Speech received" },
  { id: "understand", label: "Understand", hint: "Language and meaning" },
  { id: "confirm", label: "Confirm", hint: "Elder says yes or no" },
  { id: "record", label: "Record", hint: "Saved, with permission" },
  { id: "connect", label: "Connect", hint: "Family and alerts" },
  { id: "respond", label: "Respond", hint: "Spoken back" },
];
const ZERO: Record<Stage, number> = { listen: 0, understand: 0, confirm: 0, record: 0, connect: 0, respond: 0 };

const PHONE_W = 390;
const PHONE_H = 800;
const BEZEL = 9;
const FULL_W = PHONE_W + BEZEL * 2;
const FULL_H = PHONE_H + BEZEL * 2;

function Phone({ label, tag, children }: { label: string; tag: string; children: React.ReactNode }) {
  return (
    <section className="xp-phone-col" aria-label={label}>
      <div className="xp-phone" style={{ width: `calc(${FULL_W}px * var(--xp-s))`, height: `calc(${FULL_H}px * var(--xp-s))` }}>
        <div className="xp-bezel" style={{ width: FULL_W, height: FULL_H, transform: "scale(var(--xp-s))" }}>
          <div className="xp-screen" style={{ width: PHONE_W, height: PHONE_H }}>{children}</div>
        </div>
      </div>
      <p className="xp-caption"><strong>{label}</strong><span>{tag}</span></p>
    </section>
  );
}

function Link({ lit, pulse }: { lit: boolean; pulse: number }) {
  return (
    <div className="xp-link" aria-hidden="true" data-lit={lit}>
      <svg viewBox="0 0 80 40" width="100%" height="40" preserveAspectRatio="none">
        <path d="M2,20 C26,2 54,38 78,20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray="4 5" strokeLinecap="round" />
        {pulse > 0 && (
          <circle key={pulse} r="5" fill="currentColor">
            <animateMotion dur="1.1s" repeatCount="1" path="M2,20 C26,2 54,38 78,20" fill="freeze" />
            <animate attributeName="opacity" values="0;1;1;0" dur="1.1s" repeatCount="1" />
          </circle>
        )}
      </svg>
    </div>
  );
}

const dot = { info: "#6b5fb5", ok: "#2f7a49", wait: "#a87000", alert: "#b3261e" } as const;

function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="xp-row">
      <span>{label}</span>
      <b data-empty={!value}>{value ?? "waiting…"}</b>
      {value && <i title="Confirmed in conversation" aria-label="confirmed">✓</i>}
    </div>
  );
}

function CarePanel({ feed, items }: { feed: Feed | null; items: FeedItem[] }) {
  const p = feed?.profile;
  const drafts = feed?.drafts.filter((d) => d.status === "draft") ?? [];
  return (
    <div className="xp-care">
      <header>
        <div>
          <h2>Care Intelligence</h2>
          <p>What AVoiceAway understood and did</p>
        </div>
        <span className="xp-live"><i />Live</span>
      </header>

      <div className="xp-card" data-testid="care-profile">
        <h3>Profile, only as confirmed</h3>
        <Row label="Name" value={p?.name ?? null} />
        <Row label="Age" value={p?.age != null ? String(p.age) : null} />
        <Row label="Language" value={p && (p.onboarded || (p.step && p.step !== "language")) ? p.language : null} />
        <Row label="Voice" value={p?.name ? (p.voice === "male" ? "Man’s voice" : "Woman’s voice") : null} />
      </div>

      <div className="xp-card" data-testid="care-memories">
        <h3>Remembered, with permission</h3>
        {feed?.memories.length ? (
          <div className="xp-chips">
            {feed.memories.map((m, i) => (
              <span key={i}>{m.kind === "family" ? `${m.label}: ${m.value}` : m.label}</span>
            ))}
          </div>
        ) : (
          <p className="xp-empty">Nothing kept yet. Only after a spoken yes.</p>
        )}
      </div>

      <div className="xp-card" data-testid="care-medicines">
        <h3>Medicines</h3>
        {drafts.map((d, i) => (
          <p key={`d${i}`} className="xp-med" data-state="draft"><b>{d.heardName}</b> <em>Draft · a caregiver must check the prescription</em></p>
        ))}
        {feed?.medicines.map((m, i) => (
          <p key={`m${i}`} className="xp-med" data-state="verified"><b>{m.name}</b> <em>{m.doseText} · verified by caregiver</em></p>
        ))}
        {!drafts.length && !feed?.medicines.length && <p className="xp-empty">None yet.</p>}
      </div>

      <div className="xp-sharing" data-on={Boolean(feed?.sharing)} data-testid="care-sharing">
        {feed?.sharing ? "Shared with family, with the elder’s consent" : "Private to the elder. Family sees nothing yet."}
      </div>

      <div className="xp-stream" data-testid="care-stream" aria-live="polite">
        <h3>Events</h3>
        <ol>
          {[...items].reverse().slice(0, 14).map((it, i) => (
            <li key={`${it.id}-${i}`} data-tone={it.tone} style={{ ["--c" as string]: dot[it.tone] }}>
              <i /> <span>{it.title}</span>
            </li>
          ))}
          {items.length === 0 && <li className="xp-empty">Waiting for the first words…</li>}
        </ol>
      </div>
      <p className="xp-note">Shows events, never your words or the model’s reasoning.</p>
    </div>
  );
}

export function ExperienceClient() {
  const [started, setStarted] = useState<boolean | null>(null);
  const [epoch, setEpoch] = useState(0);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [counts, setCounts] = useState<Record<Stage, number>>(ZERO);
  const [pulse, setPulse] = useState({ left: 0, right: 0 });
  const [sound, setSound] = useState(false);
  const [clean, setClean] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastId = useRef(0);
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(false);
  const top = useRef<HTMLElement | null>(null);
  const bottom = useRef<HTMLElement | null>(null);

  // Phones scale to fit the window; below the minimum scale the page scrolls instead of shrinking text further.
  useLayoutEffect(() => {
    const fit = () => {
      const h = window.innerHeight - (top.current?.offsetHeight ?? 90) - (bottom.current?.offsetHeight ?? 110) - 80;
      const wFit = (window.innerWidth - 48 - 2 * 56) / (3 * FULL_W);
      const s = Math.max(0.56, Math.min(1, h / (FULL_H + 44), wFit));
      document.documentElement.style.setProperty("--xp-s", s.toFixed(3));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [started, clean]);

  const chime = useCallback(() => {
    const ctx = audio.current;
    if (!ctx || !soundRef.current) return;
    const t = ctx.currentTime;
    [660, 880].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.22);
      g.gain.exponentialRampToValueAtTime(0.18, t + i * 0.22 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.22 + 0.4);
      o.connect(g).connect(ctx.destination);
      o.start(t + i * 0.22);
      o.stop(t + i * 0.22 + 0.45);
    });
  }, []);

  const absorb = useCallback(
    (data: Feed, initial = false) => {
      setFeed(data);
      lastId.current = data.lastId;
      if (!data.items.length) return;
      setItems((cur) => [...cur, ...data.items].slice(-80));
      setCounts((cur) => {
        const next = { ...cur };
        for (const it of data.items) next[it.stage] += 1;
        return next;
      });
      if (initial) return;
      const toFamily = data.items.some((i) => i.stage === "connect");
      setPulse((p) => ({ left: p.left + 1, right: toFamily ? p.right + 1 : p.right }));
      // A short chime only when a real alert has just been raised for the family.
      if (data.items.some((i) => i.title.startsWith("Alert requested"))) chime();
    },
    [chime],
  );

  useEffect(() => {
    setClean(new URLSearchParams(window.location.search).get("clean") === "1");
    void (async () => {
      const res = await fetch("/api/experience/feed?after=0", { cache: "no-store" }).catch(() => null);
      setStarted(Boolean(res?.ok));
      if (res?.ok) absorb((await res.json()) as Feed, true);
    })();
  }, [absorb]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "h" && !(e.target instanceof HTMLInputElement)) setClean((c) => !c);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!started) return;
    let stop = false;
    const tick = async () => {
      if (stop || document.visibilityState !== "visible") return;
      const res = await fetch(`/api/experience/feed?after=${lastId.current}`, { cache: "no-store" }).catch(() => null);
      if (!res || stop) return;
      if (res.status === 401 || res.status === 403) return setStarted(false);
      if (res.ok) absorb((await res.json()) as Feed);
    };
    const t = setInterval(tick, 1000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [started, absorb]);

  async function start() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/experience/start", { method: "POST" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError("Could not start. Try again in a moment.");
    lastId.current = 0;
    setItems([]);
    setFeed(null);
    setCounts(ZERO);
    setPulse({ left: 0, right: 0 });
    setEpoch((e) => e + 1);
    setStarted(true);
  }

  async function toggleSound() {
    if (!audio.current) audio.current = new AudioContext();
    await audio.current.resume();
    soundRef.current = !soundRef.current;
    setSound(soundRef.current);
    if (soundRef.current) chime(); // lets the presenter hear the level once
  }

  return (
    <main className="xp" data-testid="experience" data-clean={clean}>
      <header ref={top} className="xp-top">
        <div className="xp-brand">
          <span className="xp-word">AVoiceAway</span>
          <span className="xp-synth" data-testid="synthetic-label">Synthetic demonstration · fictional details only</span>
        </div>
        <div className="xp-head">
          <h1>One voice. A connected family.</h1>
          <p>Speak naturally and watch care happen in real time.</p>
        </div>
        {!clean && (
          <div className="xp-controls" role="group" aria-label="Presenter controls">
            <button type="button" onClick={() => void start()} disabled={busy} data-testid="xp-restart">{started ? "Restart demo" : "Start demo"}</button>
            <button type="button" onClick={() => void toggleSound()} aria-pressed={sound} data-testid="xp-sound">Alert sound: {sound ? "on" : "off"}</button>
            <button type="button" onClick={() => setClean(true)}>Hide controls (H)</button>
          </div>
        )}
      </header>

      {!started ? (
        <div className="xp-start">
          <div>
            <h2>Start with an empty household</h2>
            <p>One tap creates a private synthetic household with a separate elder phone and family phone. Nothing is filled in. Use fictional names only.</p>
            <button type="button" className="xp-go" onClick={() => void start()} disabled={busy || started === null} data-testid="xp-start">Start the live experience</button>
            {error && <p role="alert" className="xp-error">{error}</p>}
          </div>
        </div>
      ) : (
        <div className="xp-stage">
          <Phone label="The Elder" tag="Hands-free voice. One tap to begin.">
            <iframe key={`e${epoch}`} title="Elder phone" src="/elder?stage=1" allow="microphone; autoplay" width={PHONE_W} height={PHONE_H} data-testid="frame-elder" />
          </Phone>
          <Link lit={items.length > 0} pulse={pulse.left} />
          <Phone label="Care Intelligence" tag="What the system really did">
            <CarePanel feed={feed} items={items} />
          </Phone>
          <Link lit={Boolean(feed?.sharing)} pulse={pulse.right} />
          <Phone label="The Family" tag="Private until the elder agrees">
            <iframe key={`f${epoch}`} title="Family phone" src="/caregiver" width={PHONE_W} height={PHONE_H} data-testid="frame-family" />
          </Phone>
        </div>
      )}

      <footer ref={bottom} className="xp-loop" aria-label="The care loop">
        <ol>
          {STAGES.map((s, i) => (
            <li key={s.id} data-lit={counts[s.id] > 0} data-testid={`stage-${s.id}`}>
              <span key={counts[s.id]} className="xp-node" data-flash={counts[s.id] > 0}>{i + 1}</span>
              <b>{s.label}</b>
              <small>{s.hint}</small>
              {counts[s.id] > 0 && <em>{counts[s.id]}</em>}
            </li>
          ))}
        </ol>
        <p>Each stage lights only when it really happens. Self-reports are never shown as verified.</p>
      </footer>
    </main>
  );
}
