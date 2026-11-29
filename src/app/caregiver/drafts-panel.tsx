"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { MedicineDraft } from "@/server/care/med-drafts";

const SLOTS = ["morning", "afternoon", "evening", "night"] as const;

function Draft({ draft, elderName }: { draft: MedicineDraft; elderName: string }) {
  const router = useRouter();
  const [name, setName] = useState(draft.heardName);
  const [dose, setDose] = useState("");
  const [slots, setSlots] = useState<string[]>(draft.heardSlots);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/care/drafts/${draft.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (res?.ok) return router.refresh();
    const json = await res?.json().catch(() => ({}));
    setError(json?.error?.message ?? "Could not save. Check the details and try again.");
  }

  return (
    <li className="vc-card flex flex-col gap-3" data-testid="med-draft">
      <p className="vc-kicker">Needs your check · heard from {elderName}</p>
      <p className="vc-med">{draft.heardName}</p>
      <p className="vc-heard">
        {draft.heardSlots.length > 0 ? <>In the {draft.heardSlots.join(" and ")}. </> : null}This is only what they said. No reminders run until you check it against the prescription.
      </p>
      <label className="flex flex-col gap-1">
        <span>Medicine name</span>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </label>
      <label className="flex flex-col gap-1">
        <span>Dose, exactly as on the prescription</span>
        <input className="field" value={dose} onChange={(e) => setDose(e.target.value)} maxLength={80} placeholder="for example 40 mg, one tablet" />
      </label>
      <fieldset className="flex flex-wrap gap-3">
        <legend>Times of day</legend>
        {SLOTS.map((s) => (
          <label key={s} className="flex items-center gap-2">
            <input type="checkbox" checked={slots.includes(s)} onChange={(e) => setSlots((cur) => (e.target.checked ? [...cur, s] : cur.filter((x) => x !== s)))} />
            {s}
          </label>
        ))}
      </fieldset>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />I checked the name and dose against the prescription
      </label>
      {error && (
        <p role="alert" className="font-semibold" style={{ color: "var(--bad-ink)" }}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-primary" disabled={busy || !checked || !dose.trim() || slots.length === 0} onClick={() => send({ action: "confirm", name, doseText: dose, slots, checkedAgainstPrescription: true })}>
          Add to medicine list
        </button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => send({ action: "dismiss" })}>
          Dismiss
        </button>
      </div>
    </li>
  );
}

export function DraftsPanel({ drafts, elderName }: { drafts: MedicineDraft[]; elderName: string }) {
  if (drafts.length === 0) return null;
  return (
    <section aria-labelledby="drafts-heading" className="flex flex-col gap-3">
      <h2 id="drafts-heading" className="text-lg">Medicines to check</h2>
      <ul className="flex flex-col gap-3">
        {drafts.map((d) => (
          <Draft key={d.id} draft={d} elderName={elderName} />
        ))}
      </ul>
    </section>
  );
}
