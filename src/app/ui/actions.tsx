"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { words, type Lang } from "../elder/i18n";

type ApiResult<T> = { ok: true; data: T } | { ok: false; message: string };

async function postJson<T>(url: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, message: json?.error?.message ?? `Request failed (${res.status}).` };
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, message: "Network error. Check your connection and try again." };
  }
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run<T>(fn: () => Promise<ApiResult<T>>, onOk: (data: T) => void) {
    setBusy(true);
    setError(null);
    const result = await fn();
    setBusy(false);
    if (result.ok) onOk(result.data);
    else setError(result.message);
  }
  const errorView = error ? (
    <p role="alert" className="font-semibold" style={{ color: "var(--bad-ink)" }}>
      {error}
    </p>
  ) : null;
  return { busy, run, errorView };
}

export function StartDemoButton() {
  const router = useRouter();
  const { busy, run, errorView } = useAction();
  const start = (kind: "fresh" | "sample") => run(() => postJson("/api/demo", { kind }), () => router.push("/caregiver"));
  return (
    <div className="flex flex-col gap-3">
      <button className="btn-primary" disabled={busy} onClick={() => start("fresh")} data-testid="demo-fresh">
        {busy ? "Creating…" : "Start a fresh experience"}
      </button>
      <p className="muted text-sm">An empty synthetic household. The elder&apos;s phone does the setup by voice only.</p>
      <button className="btn-secondary" disabled={busy} onClick={() => start("sample")} data-testid="demo-sample">
        Explore a sample family
      </button>
      <p className="muted text-sm">A populated synthetic household, labelled as a sample, for looking around straight away.</p>
      {errorView}
    </div>
  );
}

export function PairForm() {
  const router = useRouter();
  const { busy, run, errorView } = useAction();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => postJson<{ role: string }>("/api/pair", { code, displayName: name || undefined }),
          (data) => router.push(data.role === "elder" ? "/elder" : "/caregiver"),
        );
      }}
    >
      <label className="flex flex-col gap-1 font-semibold">
        Pairing code
        <input
          className="field text-xl tracking-widest uppercase"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="one-time-code"
          placeholder="XXXX-XXXX"
          required
        />
      </label>
      <label className="flex flex-col gap-1 font-semibold">
        Your name <span className="font-normal text-stone-600">(only for caregiver codes)</span>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </label>
      <button className="btn-secondary" disabled={busy} type="submit">
        {busy ? "Pairing…" : "Pair this device"}
      </button>
      {errorView}
    </form>
  );
}

export function InviteButton({ role, label }: { role: "elder" | "caregiver"; label: string }) {
  const { busy, run, errorView } = useAction();
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <button className="btn-secondary" disabled={busy} onClick={() => run(() => postJson<{ code: string; expiresAt: string }>("/api/invites", { role }), setInvite)}>
        {label}
      </button>
      {invite && (
        <p aria-live="polite">
          Code: <strong data-testid={`invite-code-${role}`} className="font-mono text-2xl tracking-widest">{invite.code}</strong>
          <br />
          <span className="text-sm text-stone-700">Single use · expires at {new Date(invite.expiresAt).toLocaleTimeString()}</span>
        </p>
      )}
      {errorView}
    </div>
  );
}

export function ConsentToggle({ granted, lang = "en-IN" }: { granted: boolean; lang?: Lang }) {
  const w = words(lang);
  const router = useRouter();
  const { busy, run, errorView } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <button
        className={granted ? "btn-secondary" : "btn-primary"}
        disabled={busy}
        onClick={() => run(() => postJson("/api/consents", { granted: !granted }), () => router.refresh())}
      >
        {granted ? w.shareStop : w.shareYes}
      </button>
      {errorView}
    </div>
  );
}

/** The elder chooses which kinds of information family may see, under the master consent. */
export function SharingChoices({ medication, wellness, lang = "en-IN" }: { medication: boolean; wellness: boolean; lang?: Lang }) {
  const w = words(lang);
  const router = useRouter();
  const { busy, run, errorView } = useAction();
  const row = (category: "medication" | "wellness", shared: boolean, label: string) => (
    <label className="flex min-h-12 items-center justify-between gap-3">
      <span className="font-semibold">{label}</span>
      <input
        type="checkbox"
        className="h-7 w-7"
        checked={shared}
        disabled={busy}
        data-testid={`share-${category}`}
        onChange={(e) => run(() => postJson("/api/sharing", { category, shared: e.target.checked }), () => router.refresh())}
      />
    </label>
  );
  return (
    <fieldset className="flex flex-col gap-1 rounded-xl border border-stone-300 p-3">
      <legend className="px-1 text-sm font-semibold text-stone-700">{w.canSee}</legend>
      {row("medication", medication, w.seeMeds)}
      {row("wellness", wellness, w.seeWell)}
      {errorView}
    </fieldset>
  );
}

/** The elder chooses how AVoiceAway sounds and how it talks. Applies to later replies; AVoiceAway stays an AI either way. */
export function CompanionChoices({ voice, style, address, lang = "en-IN" }: { voice: "female" | "male"; style: "friend" | "family"; address: "respectful" | "amma" | "nanna"; lang?: Lang }) {
  const w = words(lang);
  const router = useRouter();
  const { busy, run, errorView } = useAction();
  const group = <K extends "voice" | "style" | "address">(key: K, legend: string, current: string, options: [string, string][]) => (
    <fieldset className="flex flex-col gap-1">
      <legend className="font-semibold">{legend}</legend>
      {options.map(([value, label]) => (
        <label key={value} className="flex min-h-12 items-center gap-3">
          <input type="radio" name={key} className="h-6 w-6" checked={current === value} disabled={busy} data-testid={`${key}-${value}`} onChange={() => run(() => postJson("/api/voice/preferences", { [key]: value }), () => router.refresh())} />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
  return (
    <section className="flex flex-col gap-3" aria-labelledby="companion-heading">
      <h2 id="companion-heading" className="sr-only">{w.compHeading}</h2>
      {group("voice", w.voiceLegend, voice, [["female", w.woman], ["male", w.man]])}
      {group("style", w.mannerLegend, style, [["friend", w.friend], ["family", w.family]])}
      {group("address", w.addrLegend, address, [["respectful", w.addrResp], ["amma", w.addrAmma], ["nanna", w.addrNanna]])}
      <p className="text-sm text-stone-700">{w.aiNote}</p>
      {errorView}
    </section>
  );
}

export function RevokeDeviceButton({ sessionId, label }: { sessionId: string; label: string }) {
  const router = useRouter();
  const { busy, run, errorView } = useAction();
  return (
    <span className="flex flex-col gap-1">
      <button className="btn-secondary min-h-10 py-1 text-sm" disabled={busy} onClick={() => run(() => postJson(`/api/devices/${sessionId}/revoke`), () => router.refresh())}>
        {label}
      </button>
      {errorView}
    </span>
  );
}

type ProviderLabels = Record<"sarvam" | "anthropic" | "gemini" | "elevenlabs", { configured: boolean; verified: boolean; label: string }>;

/** Runs the real connectivity check (a few tiny calls) and shows what each provider answered. */
export function VerifyProvidersButton() {
  const { busy, run, errorView } = useAction();
  const [result, setResult] = useState<ProviderLabels | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <button className="btn-secondary" disabled={busy} onClick={() => run(() => postJson<{ providers: ProviderLabels }>("/api/providers/verify"), (d) => setResult(d.providers))}>
        {busy ? "Checking…" : "Check voice and conversation connections"}
      </button>
      {result && (
        <ul aria-live="polite" data-testid="verify-result" className="text-sm">
          <li>Sarvam (speech): {result.sarvam.label}</li>
          <li>Claude (understanding): {result.anthropic.label}</li>
          <li>Gemini (understanding): {result.gemini.label}</li>
          <li>ElevenLabs (voice): {result.elevenlabs.label}</li>
        </ul>
      )}
      {errorView}
    </div>
  );
}

export function SignOutButton({ lang = "en-IN" }: { lang?: Lang }) {
  const w = words(lang);
  const router = useRouter();
  const { busy, run, errorView } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <button className="btn-secondary" disabled={busy} onClick={() => run(() => postJson("/api/auth/logout"), () => router.push("/"))}>
        {w.signOut}
      </button>
      {errorView}
    </div>
  );
}
