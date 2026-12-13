"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import { CarePanel, type Feed } from "./care-panel";
import type { FeedItem, Stage } from "@/server/experience";

const STAGES: { id: Stage; label: string; hint: string }[] = [
  { id: "listen", label: "Heard", hint: "Speech received" },
  { id: "understand", label: "Understood", hint: "Language and meaning" },
  { id: "confirm", label: "Confirmed", hint: "Elder says yes or no" },
  { id: "record", label: "Recorded", hint: "Saved, with permission" },
  { id: "connect", label: "Family action", hint: "Family and alerts" },
  { id: "respond", label: "Spoken back", hint: "Reply played" },
];
// Pairing a device or adding a contact is setup. Connect lights only for a family action after onboarding with the elder's sharing consent
// (or a raised alert, which is guidance the family must see), never for setup.
const realFamilyAction = (d: Feed, it: FeedItem) =>
  !it.title.startsWith("A device") && !it.title.startsWith("Family contact") && d.profile.onboarded && (d.sharing || it.title.startsWith("Alert"));
// Scene-colour field behind the stage: [top-left glow, bottom-right glow] per real state.
const FIELD: Record<string, [string, string]> = {
  idle: ["#efe6fb", "#fbe5d3"], understand: ["#e6dcfa", "#f6e6cf"], listen: ["#e6dcfa", "#f6e6cf"], confirm: ["#f7ecc2", "#f7e0d2"],
  record: ["#d9e8d3", "#efe6fb"], connect: ["#d9e8d3", "#f9dccb"], respond: ["#e9e1f7", "#fbe5d3"], alert: ["#f6c9c2", "#fbe9dc"],
};
const ZERO: Record<Stage, number> = { listen: 0, understand: 0, confirm: 0, record: 0, connect: 0, respond: 0 };

const PHONE_W = 430;
const PHONE_H = 800;
const BEZEL = 4;
const FULL_W = PHONE_W + BEZEL * 2;
const FULL_H = PHONE_H + BEZEL * 2;

const WIDE_W = Math.round(PHONE_W * 1.25); // the Care Intelligence panel is wider than a phone so the three screens fill the canvas

function Phone({ label, tag, children, wide = false }: { label: string; tag: string; children: React.ReactNode; wide?: boolean }) {
  const w = wide ? WIDE_W : PHONE_W;
  const fw = w + BEZEL * 2;
  return (
    <section className="xp-phone-col" aria-label={label}>
      <div className="xp-phone" style={{ width: `calc(${fw}px * var(--xp-s))`, height: `calc(${FULL_H}px * var(--xp-s))` }}>
        <div className="xp-bezel" style={{ width: fw, height: FULL_H, transform: "scale(var(--xp-s))" }}>
          <div className="xp-screen" style={{ width: w, height: PHONE_H }}>{children}</div>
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

export function ExperienceClient() {
  const [started, setStarted] = useState<boolean | null>(null);
  const autoStarted = useRef(false);
  // Signed in on /presenter in this browser: live calls can ring only for a household that was started while signed in.
  const [presenter, setPresenter] = useState(false);
  const presenterRef = useRef(false);
  const [epoch, setEpoch] = useState(0);
  const [look, setLook] = useState(""); // ?look=spark on /experience shows the spark look on the elder screen
  const [intro, setIntro] = useState(true); // opening title, about 2.5 s, never blocks clicks
  useEffect(() => {
    if (new URLSearchParams(location.search).get("look") === "spark") setLook("&look=spark");
    const t = setTimeout(() => setIntro(false), window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 400 : 2600);
    return () => clearTimeout(t);
  }, []);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [counts, setCounts] = useState<Record<Stage, number>>(ZERO);
  const [pulse, setPulse] = useState({ left: 0, right: 0 });
  const [sound, setSound] = useState(false);
  const [clean, setClean] = useState(false);
  // Presenter mode (?cam=1): camera controls and corner; on a phone it is also the only way to see any of the top controls.
  const [presenterCam, setPresenterCam] = useState(false);
  const [cam, setCam] = useState(false);
  useEffect(() => {
    const on = new URLSearchParams(window.location.search).get("cam") === "1";
    setPresenterCam(on);
    setCam(on);
  }, []);
  const toggleCam = useCallback(() => setCam((c) => !c), []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pairName, setPairName] = useState(""); // optional: the family types her name; if empty she says it by voice
  const [pairCode, setPairCode] = useState<string | null>(null); // the one-time code shown on the family side
  const [codeIn, setCodeIn] = useState(""); // typed on the elder's phone
  const lastId = useRef(0);
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(false);
  const top = useRef<HTMLElement | null>(null);
  const bottom = useRef<HTMLElement | null>(null);

  // Phones scale to fit the window; below the minimum scale the page scrolls instead of shrinking text further.
  useLayoutEffect(() => {
    const fit = () => {
      // On a wide canvas the six stages sit in a right-hand rail above the presenter camera, so they take no height from the phones.
      const h = window.innerHeight - (top.current?.offsetHeight ?? 90) - (window.innerWidth > 900 ? 0 : (bottom.current?.offsetHeight ?? 110)) - 30;
      const wFit = (window.innerWidth - 48 - 262 - 2 * 44) / (2 * FULL_W + WIDE_W + 2 * BEZEL);
      // On a phone the screens are stacked, so only the width matters: the widest one (Care Intelligence) must fit.
      const s = window.innerWidth <= 900 ? Math.min(1, (window.innerWidth - 24) / (WIDE_W + 2 * BEZEL + 18)) : Math.max(0.5, Math.min(1.3, h / (FULL_H + 34), wFit));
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
        for (const it of data.items) if (it.stage !== "connect" || realFamilyAction(data, it)) next[it.stage] += 1;
        return next;
      });
      if (initial) return;
      const toFamily = data.items.some((i) => i.stage === "connect" && realFamilyAction(data, i));
      setPulse((p) => ({ left: p.left + 1, right: toFamily ? p.right + 1 : p.right }));
      // A short chime only when a real alert has just been raised for the family.
      if (data.items.some((i) => i.title.startsWith("Alert requested"))) chime();
    },
    [chime],
  );

  useEffect(() => {
    setClean(new URLSearchParams(window.location.search).get("clean") === "1");
    void (async () => {
      const ps = await fetch("/api/presenter/session", { cache: "no-store" }).then((r) => r.json()).catch(() => null) as { presenter?: boolean } | null;
      presenterRef.current = Boolean(ps?.presenter);
      setPresenter(presenterRef.current);
      const res = await fetch("/api/experience/feed?after=0", { cache: "no-store" }).catch(() => null);
      setStarted(Boolean(res?.ok));
      // Signed in as presenter AFTER this household was started: start a fresh one (once) so the call can ring.
      let wasPresenterHousehold = "0"; try { wasPresenterHousehold = sessionStorage.getItem("xp-hh-presenter") ?? "0"; } catch { /* ignore */ }
      if (res?.ok && presenterRef.current && wasPresenterHousehold !== "1" && !autoStarted.current) { autoStarted.current = true; void start(); return; }
      if (res?.ok) absorb((await res.json()) as Feed, true);
      // No session yet: connect both sides at once so the page is live on open. ?pair=1 keeps the manual one-time-code screen.
      else if (!autoStarted.current && new URLSearchParams(window.location.search).get("pair") !== "1") { autoStarted.current = true; void start(); }
    })();
  }, [absorb]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "h" && !(e.target instanceof HTMLInputElement)) setClean((c) => !c);
      if (presenterCam && e.key.toLowerCase() === "c" && !e.ctrlKey && !e.metaKey && !(e.target instanceof HTMLInputElement)) toggleCam();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleCam, presenterCam]);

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

  // Choreography. Every motion below is triggered by real backend state (a new event, a raised or acknowledged alert, consent), never by a timer.
  const alertOpen = Boolean(feed?.alert && !feed.alert.acknowledged && feed.alert.state === "open");
  const alertAcked = Boolean(feed?.alert?.acknowledged);
  const newest = [...items].reverse().find((i) => !i.title.startsWith("A device") && !i.title.startsWith("Family contact") && i.title !== "Speech received" && i.title !== "Reply prepared");
  const field = alertOpen ? "alert" : newest && feed?.profile.onboarded ? newest.stage : newest?.stage === "understand" ? "understand" : "idle";
  const calm = useRef(false);
  useEffect(() => {
    calm.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);
  useEffect(() => {
    const [a, b] = FIELD[field] ?? FIELD.idle;
    gsap.to(".xp", { "--xp-a": a, "--xp-b": b, duration: calm.current ? 0 : 1.4, ease: "power2.out", overwrite: true });
  }, [field]);
  useEffect(() => {
    if (calm.current) return;
    gsap.fromTo(".xp-head h1", { yPercent: 18, opacity: 0, letterSpacing: "0.02em" }, { yPercent: 0, opacity: 1, letterSpacing: "-0.025em", duration: 1.1, ease: "expo.out" });
  }, []);
  useEffect(() => {
    if (calm.current || pulse.right === 0) return;
    gsap.fromTo('.xp-family iframe', { boxShadow: "0 0 0 0 rgba(120,160,110,.0)" }, { boxShadow: "0 0 0 14px rgba(120,160,110,.28)", duration: 0.7, yoyo: true, repeat: 1, ease: "sine.inOut" });
  }, [pulse.right]);
  useEffect(() => {
    if (calm.current || !alertAcked) return;
    gsap.fromTo('.xp-elder iframe', { boxShadow: "0 0 0 0 rgba(120,160,110,.0)" }, { boxShadow: "0 0 0 16px rgba(120,160,110,.35)", duration: 0.9, yoyo: true, repeat: 1, ease: "sine.inOut" });
  }, [alertAcked]);

  // Both frames grow to their content so nothing scrolls inside a panel: the elder phone and the family dashboard show every
  // word, font and icon; at most the page scrolls once. Same-origin frames, so their documents can be measured.
  useEffect(() => {
    const t = setInterval(() => {
      for (const [sel, wide, narrow] of [[".xp-elder iframe", 130, 0.82], [".xp-family iframe", 330, 0.8]] as const) {
        const f = document.querySelector<HTMLIFrameElement>(sel);
        const d = f?.contentDocument;
        if (!f || !d?.documentElement) continue;
        const floor = innerWidth <= 900 ? narrow * innerHeight : Math.max(420, innerHeight - wide);
        let extra = 0;
        for (const e of d.querySelectorAll<HTMLElement>("*")) if (e.clientHeight > 100 && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 2) extra = Math.max(extra, e.scrollHeight - e.clientHeight);
        const need = Math.ceil(Math.max(floor, d.documentElement.scrollHeight + extra));
        if (Math.abs(need - f.clientHeight) > 2) f.style.height = need + "px";
      }
    }, 500);
    return () => clearInterval(t);
  }, []);

  async function start() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/experience/start", { method: "POST" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError("Could not start. Try again in a moment.");
    try { sessionStorage.setItem("xp-hh-presenter", presenterRef.current ? "1" : "0"); } catch { /* private mode: the check below just runs again */ }
    begin();
  }

  function begin() {
    lastId.current = 0;
    setItems([]);
    setFeed(null);
    setCounts(ZERO);
    setPulse({ left: 0, right: 0 });
    setPairCode(null);
    setCodeIn("");
    setEpoch((e) => e + 1);
    setStarted(true);
  }

  // Step 1, family side: a fresh household and a one-time code. Step 2, elder side: type the code to pair her phone.
  async function makeCode() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/experience/pair-start", { method: "POST" }).catch(() => null);
    setBusy(false);
    const json = res?.ok ? ((await res.json().catch(() => null)) as { code?: string } | null) : null;
    if (!json?.code) return setError("Could not create a code. Try again in a moment.");
    setPairCode(json.code);
  }

  async function pairPhone() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/experience/pair", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: codeIn, name: pairName.trim() || undefined }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError("That code did not work. Check it and try again.");
    begin();
  }

  async function toggleSound() {
    if (!audio.current) audio.current = new AudioContext();
    await audio.current.resume();
    soundRef.current = !soundRef.current;
    setSound(soundRef.current);
    if (soundRef.current) chime(); // lets the presenter hear the level once
  }

  return (
    <main className="xp" data-testid="experience" data-clean={clean} data-cam={cam} data-presenter={presenterCam}>
      {intro && (
        <div className="xp-intro" aria-hidden="true" data-testid="xp-intro">
          <span>AVoiceAway</span>
          <svg viewBox="0 0 240 30" width="240" height="30"><path d="M0 15 Q15 0 30 15 T60 15 T90 15 T120 15 T150 15 T180 15 T210 15 T240 15" /></svg>
        </div>
      )}
      <header ref={top} className="xp-top">
        <div className="xp-brand">
          <span className="xp-word">AVoiceAway</span>
          <span className="xp-synth" data-testid="synthetic-label">Synthetic demonstration · fictional details only</span>
        </div>
        <div className="xp-head">
          <h1>Miles apart. Still together.</h1>
          <p>One voice. A connected family.</p>
        </div>
        {!clean && (
          <div className="xp-controls" role="group" aria-label="Presenter controls">
            {presenter && <span className="xp-live-chip" data-testid="xp-live-calls" role="status">Presenter: live calls on</span>}
            <button type="button" onClick={() => void start()} disabled={busy} data-testid="xp-restart">{started ? "Restart demo" : "Start demo"}</button>
            <button type="button" onClick={() => { setStarted(false); setPairCode(null); setCodeIn(""); void makeCode(); }} disabled={busy} data-testid="xp-newcode">Start over: new household + code</button>
            <button type="button" onClick={() => void toggleSound()} aria-pressed={sound} data-testid="xp-sound">Alert sound: {sound ? "on" : "off"}</button>
            {presenterCam && <button type="button" onClick={toggleCam} aria-pressed={cam} data-testid="xp-cam">Camera space: {cam ? "on" : "off"} (C)</button>}
            <button type="button" onClick={() => setClean(true)}>Hide controls (H)</button>
          </div>
        )}
      </header>

      {!started ? (
        // Pairing happens inside the same three screens the demo uses: the family phone creates the code, her phone enters it, then both turn into the demo.
        <div className="xp-stage" data-testid="xp-pairing">
          <Phone label="The Elder" tag="Her phone: enters the code">
            <div className="xp-ps">
              <span className="xp-ps-brand">AVoiceAway</span>
              <h2>Pair this phone</h2>
              <p>Enter the one-time code the family created on their phone.</p>
              <label>Pairing code<input value={codeIn} maxLength={32} onChange={(e) => setCodeIn(e.target.value)} disabled={!pairCode} autoComplete="off" data-testid="pair-input" /></label>
              <button type="button" className="xp-go" onClick={() => void pairPhone()} disabled={busy || !pairCode || !codeIn.trim()} data-testid="pair-go">Pair her phone</button>
              <button type="button" className="xp-quiet" onClick={() => void start()} disabled={busy || started === null} data-testid="xp-start">Skip pairing: start the live experience</button>
              {error && <p role="alert" className="xp-error">{error}</p>}
            </div>
          </Phone>
          <Link lit={false} pulse={0} />
          <Phone label="Care Intelligence" tag="What the system really did" wide>
            <CarePanel feed={null} items={[]} />
          </Phone>
          <Link lit={false} pulse={0} />
          <Phone label="The Family" tag="The family phone creates the code">
            <div className="xp-ps">
              <span className="xp-ps-brand">AVoiceAway</span>
              <h2>Pair her phone</h2>
              <p>Add her name if you like, then create a one-time code for her phone.</p>
              <label>Her name (optional)<input value={pairName} maxLength={60} onChange={(e) => setPairName(e.target.value)} data-testid="pair-name" /></label>
              {pairCode ? (
                <>
                  <p className="xp-code" data-testid="pair-code" aria-live="polite">{pairCode}</p>
                  <p className="xp-ps-hint">Enter this code on her phone.</p>
                </>
              ) : (
                <button type="button" className="xp-go" onClick={() => void makeCode()} disabled={busy || started === null} data-testid="pair-make">Create pairing code</button>
              )}
            </div>
          </Phone>
        </div>
      ) : (
        // Two real applications on one paired synthetic household: the elder's phone app (left, about 28%) and the family dashboard (right,
        // about 72%) with Care Intelligence folded in beneath it. On a phone the same two sections stack, the elder app first and full width.
        <div className="xp-stage xp-bite" data-testid="xp-bite">
          <section className="xp-elder" aria-label="The Elder">
            <iframe key={`e${epoch}`} title="Elder phone" src={`/elder?stage=1${look}`} allow="microphone; autoplay" data-testid="frame-elder" />
            <p className="xp-caption"><strong>The Elder</strong><span>Hands-free voice. One tap to begin.</span></p>
          </section>
          <section className="xp-family" aria-label="The Family">
            <iframe key={`f${epoch}`} title="Family dashboard" src="/caregiver?stage=1" data-testid="frame-family" />
            <CarePanel feed={feed} items={items} compact />
          </section>
        </div>
      )}

      <footer ref={bottom} className="xp-loop" aria-label="The care loop">
        <ol>
          {STAGES.map((s, i) => (
            <li key={s.id} data-lit={counts[s.id] > 0} data-testid={`stage-${s.id}`}>
              <span key={counts[s.id]} className="xp-node" data-flash={counts[s.id] > 0}>{i + 1}</span>
              <b>{s.label}</b>
              <small>{s.hint}</small>
              
            </li>
          ))}
        </ol>
        <p>Each stage lights only when it really happens. Self-reports are never shown as verified.</p>
      </footer>
    </main>
  );
}
