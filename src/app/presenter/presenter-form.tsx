"use client";

import { useEffect, useState } from "react";

type Status = { configured: boolean; presenter: boolean };

export function PresenterForm() {
  const [status, setStatus] = useState<Status | null>(null);
  const [token, setToken] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = async () => setStatus((await (await fetch("/api/presenter/session", { cache: "no-store" })).json()) as Status);
  useEffect(() => void refresh(), []);

  if (!status) return <p className="muted">Checking…</p>;
  if (!status.configured) return <p>Presenter access is not set up on this server.</p>;

  if (status.presenter)
    return (
      <div className="flex flex-col gap-3">
        <p data-testid="presenter-state" className="text-lg font-bold">Signed in as presenter on this browser.</p>
        <button
          className="btn-secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await fetch("/api/presenter/session", { method: "DELETE" });
            setBusy(false);
            await refresh();
          }}
        >
          Sign out
        </button>
      </div>
    );

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMessage(null);
        const res = await fetch("/api/presenter/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
        setBusy(false);
        setToken("");
        if (res.ok) await refresh();
        else setMessage(res.status === 429 ? "Too many attempts. Try later." : "That did not match.");
      }}
    >
      <label className="flex flex-col gap-1">
        <span>Presenter secret</span>
        <input className="field" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} required />
      </label>
      <button className="btn-primary" type="submit" disabled={busy || !token}>Sign in</button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}
