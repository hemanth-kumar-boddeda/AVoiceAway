"use client";

import { ArtAlert } from "@/app/ui/art";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../ui/glyph";

type Delivery = { id: string; recipient: string; channel: string; level: number; state: string; evidence: string | null; error: string | null; attempts: number };
type Alert = { id: string; source: string; urgentKind: string | null; uncertain?: boolean; state: string; createdAt: string; acknowledgedAt: string | null; acknowledgedBy: string | null; unreached: boolean; deliveries: Delivery[] };
type Data = {
  alerts: Alert[];
  myPhone: string | null;
  telephony: { configured: boolean; receipts: boolean; allowedForThisHousehold: boolean };
  scheduler: { lastTickAt: string | null; lastError: string | null; running: boolean };
};

// Plain words for each real state. "Handed to the provider" and "delivered" are different things, and so are "seen" and "help is coming".
const STATE: Record<string, string> = {
  pending: "Waiting to be sent",
  provider_accepted: "Handed to the provider; not confirmed delivered",
  delivered: "Delivered",
  acknowledged: "Seen by this person",
  failed: "Not delivered",
  escalated: "Escalated",
};
// An in-app notice is never "sent" anywhere: it counts as delivered only when that person's screen reports showing it.
const IN_APP: Record<string, string> = { pending: "Not yet shown on their screen", delivered: "Shown on their screen", failed: "Not shown" };
const CHANNEL: Record<string, string> = { in_app: "In this app", sms: "Text message", call: "Phone call" };
const WHY: Record<string, string> = {
  provider_not_configured: "phone alerts are not set up on this server",
  no_phone_number: "no phone number saved for this person",
  blocked_synthetic_household: "demo households never contact real phones",
  blocked_not_presenter_household: "only the presenter's demonstration household may ring a phone",
  blocked_unknown_household: "the household could not be found",
  number_not_authorized: "this number is not on the verified list",
  stopped_alert_already_handled: "someone had already seen the alert",
  stopped_elder_closed_alert: "the elder closed the alert",
  call_not_answered: "the call was not answered",
  call_no_answer: "the call was not answered",
  call_busy: "the line was busy",
  sms_undelivered: "the text was not delivered",
  sms_failed: "the text failed",
};
const why = (e: string | null) => (e ? (WHY[e] ?? e.replace(/_/g, " ")) : "");

export function AlertsPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [phoneNote, setPhoneNote] = useState<string | null>(null);
  const receipted = useRef(new Set<string>());

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/alerts", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const next = (await res.json()) as Data;
      setData(next);
      setError(null);
      // The alert is on this screen: tell the server, which is the only evidence an in-app notice was delivered.
      for (const a of next.alerts) {
        if (!receipted.current.has(a.id)) {
          receipted.current.add(a.id);
          void fetch(`/api/alerts/${a.id}/receipt`, { method: "POST" })
            .then((r) => { if (!r.ok) receipted.current.delete(a.id); })
            .catch(() => receipted.current.delete(a.id)); // the next poll tries again
        }
      }
    } catch {
      setError("Could not reach AVoiceAway. Alerts shown may be out of date.");
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => document.visibilityState === "visible" && void load(), 4000);
    return () => clearInterval(t);
  }, [load]);

  async function acknowledge(id: string) {
    await fetch(`/api/alerts/${id}/ack`, { method: "POST" });
    await load();
  }

  async function savePhone(value: string | null) {
    setPhoneNote(null);
    const res = await fetch("/api/care/contact", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: value }) });
    setPhoneNote(res.ok ? (value ? "Saved." : "Removed.") : "Use international format, for example +919876543210.");
    if (res.ok) await load();
  }

  const t = data?.telephony;
  return (
    <section className="fam-panel fam-alerts" data-pane="alerts" aria-labelledby="alerts-heading" data-testid="alerts-panel" data-live={data?.alerts.some((a) => a.state === "open" || a.state === "escalated") ? "true" : undefined}>
      <h2 id="alerts-heading" className="fam-h2"><Icon name="bell" size={22} />Alerts</h2>
      {error && <p role="alert" className="fam-banner" data-tone="warn" data-testid="alerts-stale"><Icon name="wifiOff" size={20} /><span>{error}</span></p>}
      {data && data.alerts.length === 0 && <div className="fam-empty-art"><ArtAlert /><p className="fam-empty" data-testid="no-alerts"><Icon name="check" size={20} />No alerts in the last 24 hours.</p></div>}
      {data?.alerts.map((a) => {
        const live = a.state === "open" || a.state === "escalated";
        return (
          <article key={a.id} className="fam-alert" data-live={live} data-testid="alert" data-state={a.state}>
            <p className="fam-alert-title" data-testid="alert-title">
              {a.source === "sos_button" ? "Pressed the alert button" : a.uncertain ? "Possible emergency heard by voice (speech was unclear, not confirmed)" : "Asked for urgent help by voice"}
              {a.state === "closed" && " (the elder says it was a false alarm; still worth a call)"}
            </p>
            <p className="text-sm muted">{new Date(a.createdAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST</p>
            {a.state === "acknowledged" && <p data-testid="alert-acked">{a.acknowledgedBy ?? "A family member"} saw this alert. That does not mean help is on the way.</p>}
            {a.state === "escalated" && <p className="font-semibold">{t?.configured && t.allowedForThisHousehold ? "Nobody has acknowledged yet. Phone calls are being tried." : "Nobody has acknowledged yet. No phone call is placed for this demo household."}</p>}
            {a.unreached && <p className="font-semibold text-red-900" data-testid="alert-unreached">No one has acknowledged this alert after 10 minutes. Please call them now.</p>}
            <ul className="fam-deliveries">
              {a.deliveries.map((d) => (
                <li key={d.id} data-testid="delivery" data-state={d.state} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{d.recipient} · {CHANNEL[d.channel] ?? d.channel}:</span>
                  <span className={`chip ${d.state === "delivered" || d.state === "acknowledged" ? "chip-ok" : d.state === "failed" ? "chip-bad" : "chip-warn"}`}>{(d.channel === "in_app" ? IN_APP[d.state] : undefined) ?? STATE[d.state] ?? d.state}</span>
                  {d.state === "failed" && d.error ? <span>({why(d.error)})</span> : null}
                </li>
              ))}
              {a.deliveries.length === 0 && <li>The elder has not agreed to share with family, so nobody was notified.</li>}
              {a.deliveries.length > 0 && a.deliveries.every((d) => d.channel === "in_app") && <li className="muted" data-testid="no-external">No text message or phone call has been queued for this alert.</li>}
            </ul>
            {live && (
              <button type="button" className="btn-primary fam-ack w-full" onClick={() => void acknowledge(a.id)} data-testid="ack"><Icon name="check" size={20} />I have seen this alert</button>
            )}
            <p className="text-sm muted">AVoiceAway cannot call emergency services. If you cannot reach them, call 112.</p>
          </article>
        );
      })}

      {/* Below the alerts themselves, so an open alert sits directly under the heading (finale U3). */}
      <p className="fam-fine" data-testid="reminder-disclosure">
        Medicine reminders and check-ins reach your family member only while AVoiceAway is open on their phone. There is no push notification yet. If they have not answered, you are told here.
      </p>
      <details className="fam-disclosure" data-testid="phone-details">
        <summary>Text and call alerts: your phone number</summary>
        <div className="flex flex-col gap-2 pt-2">
        <label className="font-semibold" htmlFor="my-phone">Your phone number for text and call alerts</label>
        <input id="my-phone" data-testid="phone-input" className="field text-lg" placeholder="+919876543210" defaultValue={data?.myPhone ?? ""} onChange={(e) => setPhone(e.target.value)} key={data?.myPhone ?? "none"} />
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => void savePhone(phone || data?.myPhone || null)} data-testid="phone-save">Save number</button>
          {data?.myPhone && <button type="button" className="btn-secondary" onClick={() => void savePhone(null)}>Remove</button>}
        </div>
        {phoneNote && <p role="status" data-testid="phone-note">{phoneNote}</p>}
        {t && (
          <p className="text-sm muted" data-testid="telephony-note">
            {!t.configured
              ? "Text and call alerts are not set up on this server, so only in-app alerts can be delivered."
              : !t.allowedForThisHousehold
                ? "This is a demo household: texts and calls are switched off."
                : t.receipts
                  ? "Text and call alerts are set up. Delivery is shown only when the provider confirms it."
                  : "Text and call alerts can be sent, but this server cannot receive delivery confirmations, so they will show as handed to the provider only."}
            {data?.scheduler && (data.scheduler.lastTickAt ? ` Background checks last ran ${new Date(data.scheduler.lastTickAt).toLocaleTimeString("en-IN")}.` : " Background checks have not run on this server yet.")}
          </p>
        )}
        </div>
      </details>
    </section>
  );
}
