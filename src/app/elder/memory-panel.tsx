"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { words, type Lang } from "./i18n";

/** What the elder asked AVoiceAway to remember, with a button to forget each item. Shown to the elder only. */
export function MemoryPanel({ items, lang }: { items: { id: string; label: string; value: string }[]; lang: Lang }) {
  const w = words(lang);
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function forget(body: { id: string } | { all: true }) {
    setBusy(true);
    try {
      const res = await fetch("/api/memory", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (res.ok) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card flex flex-col gap-3" aria-labelledby="memory-heading" lang={lang} data-testid="memory-panel">
      <h2 id="memory-heading" className="text-lg font-bold">{w.memHeading}</h2>
      {items.length === 0 ? (
        <p data-testid="memory-empty">{w.memEmpty}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2" data-testid="memory-list">
            {items.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 text-xl">
                <span><strong>{m.label}</strong>: {m.value}</span>
                <button type="button" disabled={busy} className="btn-secondary" data-testid="memory-forget" onClick={() => void forget({ id: m.id })}>{w.memForget}</button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} className="btn-secondary" data-testid="memory-forget-all" onClick={() => void forget({ all: true })}>{w.memForgetAll}</button>
        </>
      )}
      <p className="muted text-sm">{w.memHint}</p>
    </section>
  );
}
