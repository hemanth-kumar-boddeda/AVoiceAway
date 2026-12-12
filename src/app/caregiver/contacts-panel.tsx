"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FamilyContact } from "@/server/care/contacts";

const SLOTS = ["morning", "afternoon", "evening", "night"] as const;

async function post(url: string, method: string, body: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (res?.ok) return null;
  const json = await res?.json().catch(() => ({}));
  return (json?.error?.message as string | undefined) ?? "Could not save. Check the details and try again.";
}

/** Prescribed-medicine form. Lives in the Medicines section; same endpoint as before. Sharing consent is enforced by the server. */
export function MedicineForm({ id = "add-medicine-form" }: { id?: string }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [med, setMed] = useState({ name: "", dose: "", checked: false });
  const [slots, setSlots] = useState<string[]>([]);
  async function submit() {
    setBusy(true);
    setErr(null);
    const e = await post("/api/care/medicines", "POST", { name: med.name, doseText: med.dose, slots, checkedAgainstPrescription: med.checked });
    setBusy(false);
    if (e) return setErr(e);
    setMed({ name: "", dose: "", checked: false });
    setSlots([]);
    router.refresh();
  }
  return (
    <form id={id} data-testid="medicine-form" className="flex flex-col gap-3 rounded-2xl border p-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <h3 className="font-semibold">Add a prescribed medicine</h3>
        <label className="flex flex-col gap-1"><span>Medicine name</span><input className="field" value={med.name} maxLength={60} onChange={(e) => setMed({ ...med, name: e.target.value })} /></label>
        <label className="flex flex-col gap-1"><span>Dose, exactly as on the prescription</span><input className="field" value={med.dose} maxLength={80} onChange={(e) => setMed({ ...med, dose: e.target.value })} /></label>
        <fieldset className="flex flex-wrap gap-3">
          <legend>Times of day</legend>
          {SLOTS.map((s) => (
            <label key={s} className="flex items-center gap-2"><input type="checkbox" checked={slots.includes(s)} onChange={(e) => setSlots((cur) => (e.target.checked ? [...cur, s] : cur.filter((x) => x !== s)))} />{s}</label>
          ))}
        </fieldset>
        <label className="flex items-center gap-2"><input type="checkbox" checked={med.checked} onChange={(e) => setMed({ ...med, checked: e.target.checked })} />I checked the name and dose against the prescription</label>
        <button type="submit" className="btn-primary" disabled={busy || !med.name.trim() || !med.dose.trim() || slots.length === 0 || !med.checked}>Add to medicine list</button>
      {err && <p role="alert" className="font-semibold" style={{ color: "var(--bad-ink)" }}>{err}</p>}
    </form>
  );
}

/** Caregiver completes what the elder could not say: family or emergency numbers. */
export function CompletePanel({ contacts, elderName, stage = false }: { contacts: FamilyContact[]; elderName: string; stage?: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [c, setC] = useState({ name: "", relation: "", phone: "", emergency: false });

  async function run(fn: () => Promise<string | null>, after: () => void) {
    setBusy(true);
    setErr(null);
    const e = await fn();
    setBusy(false);
    if (e) return setErr(e);
    after();
    router.refresh();
  }

  const intro = <p className="muted">Only after {elderName} has agreed to share. Everything you add is recorded with your name.</p>;
  const forms = (
    <>

      <form className="flex flex-col gap-3 rounded-2xl border p-4" onSubmit={(e) => { e.preventDefault(); void run(() => post("/api/care/contacts", "POST", { name: c.name, relation: c.relation, phone: c.phone, isEmergency: c.emergency }), () => setC({ name: "", relation: "", phone: "", emergency: false })); }}>
        <h3 className="font-semibold">Family and emergency numbers</h3>
        <p className="muted">Saved for your family&apos;s reference. AVoiceAway does not call or text them on its own.</p>
        <ul className="plain-list" data-testid="contact-list">
          {contacts.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{k.name}{k.relation ? ` (${k.relation})` : ""} · {k.phone}{k.isEmergency ? " · emergency contact" : ""}</span>
              <button type="button" className="btn-secondary" disabled={busy} onClick={() => void run(() => post("/api/care/contacts", "DELETE", { id: k.id }), () => {})}>Remove</button>
            </li>
          ))}
        </ul>
        <label className="flex flex-col gap-1"><span>Name</span><input className="field" value={c.name} maxLength={60} onChange={(e) => setC({ ...c, name: e.target.value })} /></label>
        <label className="flex flex-col gap-1"><span>Relationship (optional)</span><input className="field" value={c.relation} maxLength={40} onChange={(e) => setC({ ...c, relation: e.target.value })} /></label>
        <label className="flex flex-col gap-1"><span>Phone, international format</span><input className="field" inputMode="tel" value={c.phone} placeholder="+919876543210" onChange={(e) => setC({ ...c, phone: e.target.value })} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={c.emergency} onChange={(e) => setC({ ...c, emergency: e.target.checked })} />This is an emergency contact</label>
        <button type="submit" className="btn-primary" disabled={busy || !c.name.trim() || !c.phone.trim()}>Save contact</button>
      </form>
    </>
  );
  const failure = err && <p role="alert" className="font-semibold" style={{ color: "var(--bad-ink)" }}>{err}</p>;

  // The recording stage keeps its original open layout (its styles target these direct children).
  if (stage)
    return (
      <section aria-labelledby="complete-heading" className="flex flex-col gap-4" data-testid="complete-panel" data-stage="1">
        <h2 id="complete-heading" className="text-lg">Fill in what {elderName} could not say</h2>
        {intro}
        {forms}
        {failure}
      </section>
    );
  // On the caregiver's own screen the forms are folded away below the day's status and alerts (finale U3).
  return (
    <section aria-labelledby="complete-heading" className="flex flex-col gap-4" data-testid="complete-panel">
      <details className="complete-details" data-testid="complete-details">
        <summary className="cursor-pointer py-1">
          <h2 id="complete-heading" className="inline text-lg">Fill in what {elderName} could not say</h2>
          <span className="muted mt-0.5 block text-sm font-normal">Add a family phone number</span>
        </summary>
        <div className="flex flex-col gap-4 pt-3">
          {intro}
          {forms}
        </div>
      </details>
      {failure}
    </section>
  );
}
